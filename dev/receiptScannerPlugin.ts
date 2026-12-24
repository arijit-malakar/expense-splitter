import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"] as const;
const PER_ATTEMPT_TIMEOUT_MS = 15_000;
const getGeminiEndpoint = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const ALLOWED_CATEGORIES = new Set([
  "food",
  "transport",
  "lodging",
  "entertainment",
  "shopping",
  "utilities",
  "other",
]);
const MAX_REQUEST_BYTES = 6.5 * 1024 * 1024;

const RECEIPT_PROMPT =
  "Determine if this image or PDF is a readable purchase receipt, bill, or invoice. " +
  "If not, set isReceipt to false and all other fields to null. " +
  "If it is, set isReceipt to true and extract: merchant name as description, " +
  "final grand total paid (including tax, fees, and tip across all pages if multi-page) as amount, " +
  "receipt date in YYYY-MM-DD format, and the best matching category.";

interface ScanRequestBody {
  imageBase64?: unknown;
  mimeType?: unknown;
}

interface ParsedReceiptPayload {
  isReceipt: boolean;
  description: string | null;
  amount: number | null;
  date: string | null;
  category: string | null;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<ScanRequestBody> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on("data", (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_REQUEST_BYTES) {
        req.destroy();
        reject(new Error("PAYLOAD_TOO_LARGE"));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(raw) as ScanRequestBody);
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", reject);
  });
}

function normalizeReceiptResponse(raw: unknown): ParsedReceiptPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.isReceipt !== "boolean") return null;

  if (!obj.isReceipt) {
    return {
      isReceipt: false,
      description: null,
      amount: null,
      date: null,
      category: null,
    };
  }

  const description =
    typeof obj.description === "string" && obj.description.trim()
      ? obj.description.trim()
      : null;
  const amount =
    typeof obj.amount === "number" &&
    Number.isFinite(obj.amount) &&
    obj.amount > 0
      ? obj.amount
      : null;
  const date =
    typeof obj.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)
      ? obj.date
      : null;
  const category =
    typeof obj.category === "string" && ALLOWED_CATEGORIES.has(obj.category)
      ? obj.category
      : null;

  return { isReceipt: true, description, amount, date, category };
}

export function receiptScannerDevPlugin(apiKey: string): Plugin {
  return {
    name: "receipt-scanner-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/scan-receipt", async (req, res) => {
        if (req.method !== "POST") {
          sendJson(res, 405, { error: "Method not allowed" });
          return;
        }

        if (!apiKey) {
          sendJson(res, 500, {
            error:
              "GEMINI_API_KEY is missing. Add it to .env.local and restart the dev server.",
          });
          return;
        }

        let body: ScanRequestBody;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (message === "PAYLOAD_TOO_LARGE") {
            sendJson(res, 413, {
              error: "File exceeds the 4 MB upload limit.",
            });
            return;
          }
          sendJson(res, 400, { error: "Invalid JSON request body." });
          return;
        }

        if (
          typeof body.mimeType !== "string" ||
          !ALLOWED_MIME_TYPES.has(body.mimeType)
        ) {
          sendJson(res, 400, {
            error: "Unsupported file type. Use JPG, PNG, WebP, or PDF.",
          });
          return;
        }

        if (
          typeof body.imageBase64 !== "string" ||
          body.imageBase64.length === 0
        ) {
          sendJson(res, 400, { error: "Missing base64 file data." });
          return;
        }

        const geminiBody = {
          contents: [
            {
              parts: [
                { text: RECEIPT_PROMPT },
                {
                  inline_data: {
                    mime_type: body.mimeType,
                    data: body.imageBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            mediaResolution: "MEDIA_RESOLUTION_MEDIUM",
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              required: [
                "isReceipt",
                "description",
                "amount",
                "date",
                "category",
              ],
              properties: {
                isReceipt: { type: "BOOLEAN" },
                description: { type: "STRING", nullable: true },
                amount: { type: "NUMBER", nullable: true },
                date: { type: "STRING", nullable: true },
                category: {
                  type: "STRING",
                  nullable: true,
                  enum: Array.from(ALLOWED_CATEGORIES),
                },
              },
            },
          },
        };

        const clientAbort = new AbortController();
        res.on("close", () => {
          if (!res.writableEnded) {
            clientAbort.abort();
          }
        });

        for (let i = 0; i < GEMINI_MODELS.length; i += 1) {
          if (clientAbort.signal.aborted) return;

          const model = GEMINI_MODELS[i];
          const hasFallback = i < GEMINI_MODELS.length - 1;
          const attemptSignal = AbortSignal.any([
            clientAbort.signal,
            AbortSignal.timeout(PER_ATTEMPT_TIMEOUT_MS),
          ]);

          try {
            const upstream = await fetch(getGeminiEndpoint(model), {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
              },
              body: JSON.stringify(geminiBody),
              signal: attemptSignal,
            });

            const upstreamJson = (await upstream.json().catch(() => null)) as {
              candidates?: Array<{
                content?: { parts?: Array<{ text?: string }> };
              }>;
              error?: { message?: string };
            } | null;

            if (!upstream.ok) {
              if (upstream.status === 503 && hasFallback) {
                console.warn(
                  `[receipt-scanner] ${model} returned 503; falling back to ${GEMINI_MODELS[i + 1]}`,
                );
                continue;
              }

              if (upstream.status === 429) {
                sendJson(res, 429, {
                  error: "Scanner rate limit reached. Try again shortly.",
                });
                return;
              }

              if (upstream.status === 503) {
                sendJson(res, 503, {
                  error:
                    "Receipt scanner is temporarily busy. Please try again in a moment.",
                });
                return;
              }

              sendJson(res, 502, {
                error:
                  upstreamJson?.error?.message ||
                  "Receipt scan failed upstream.",
              });
              return;
            }

            const rawText =
              upstreamJson?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!rawText) {
              sendJson(res, 502, {
                error: "Model returned an empty response.",
              });
              return;
            }

            const normalized = normalizeReceiptResponse(JSON.parse(rawText));
            if (!normalized) {
              sendJson(res, 502, {
                error: "Model returned an unexpected schema.",
              });
              return;
            }

            sendJson(res, 200, normalized);
            return;
          } catch (error) {
            if (clientAbort.signal.aborted) return;

            if (error instanceof Error && error.name === "TimeoutError") {
              sendJson(res, 504, {
                error:
                  "Receipt scan timed out. Please try again or enter details manually.",
              });
              return;
            }

            sendJson(res, 502, {
              error: "Failed to reach receipt scanner service.",
            });
            return;
          }
        }
      });
    },
  };
}

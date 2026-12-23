import type { ExpenseCategory } from "../types";

export const ACCEPTED_RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const FILE_INPUT_ACCEPT = ACCEPTED_RECEIPT_MIME_TYPES.join(",");

const IMAGE_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_ENCODED_BYTES = 4 * 1024 * 1024;
const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024;
const TARGET_IMAGE_WIDTH = 1024;
const JPEG_QUALITY = 0.8;

const envUrl = import.meta.env.VITE_RECEIPT_SCANNER_URL;
const SCAN_ENDPOINT =
  typeof envUrl === "string" && envUrl.length > 0
    ? envUrl
    : "/api/scan-receipt";

export interface ReceiptDraft {
  description: string | null;
  amount: number | null;
  date: string | null;
  category: ExpenseCategory | null;
}

interface ReceiptScanApiResponse extends ReceiptDraft {
  isReceipt: boolean;
}

export type ReceiptScanErrorCode =
  | "UNSUPPORTED_TYPE"
  | "FILE_TOO_LARGE"
  | "IMAGE_DECODE_FAILED"
  | "NOT_A_RECEIPT"
  | "REQUEST_FAILED";

export class ReceiptScanError extends Error {
  readonly code: ReceiptScanErrorCode;

  constructor(code: ReceiptScanErrorCode, message: string) {
    super(message);
    this.name = "ReceiptScanError";
    this.code = code;
  }
}

const resolveMimeType = (file: File): string => {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "";
};

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(
          new ReceiptScanError("REQUEST_FAILED", "Count not read file data."),
        );
        return;
      }
      const commaIndex = reader.result.indexOf(",");
      resolve(
        commaIndex === -1 ? reader.result : reader.result.slice(commaIndex + 1),
      );
    };
    reader.onerror = () =>
      reject(
        new ReceiptScanError("REQUEST_FAILED", "Could not read file data."),
      );
    reader.readAsDataURL(blob);
  });

const resizeImageToJpeg = async (file: File): Promise<Blob> => {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ReceiptScanError(
      "IMAGE_DECODE_FAILED",
      "Could not open that image. Try JPG, PNG, WebP, or PDF.",
    );
  }

  try {
    const shouldResize = bitmap.width > TARGET_IMAGE_WIDTH;
    const width = shouldResize ? TARGET_IMAGE_WIDTH : bitmap.width;
    const height = shouldResize
      ? Math.max(
          1,
          Math.round((bitmap.height * TARGET_IMAGE_WIDTH) / bitmap.width),
        )
      : bitmap.height;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new ReceiptScanError(
        "IMAGE_DECODE_FAILED",
        "Browser canvas is unavailable for image processing.",
      );
    }

    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) {
      throw new ReceiptScanError(
        "IMAGE_DECODE_FAILED",
        "Could not compress image.",
      );
    }
    return blob;
  } finally {
    bitmap.close();
  }
};

const preparePayload = async (
  file: File,
): Promise<{ imageBase64: string; mimeType: string }> => {
  const mimeType = resolveMimeType(file);
  const isPdf = mimeType === "application/pdf";
  const isImage = IMAGE_MIME_TYPES.has(mimeType);

  if (!isPdf && !isImage) {
    throw new ReceiptScanError(
      "UNSUPPORTED_TYPE",
      "Unsupported file type. Upload a JPG, PNG, WebP, or PDF.",
    );
  }

  if (isPdf) {
    if (file.size > MAX_PDF_BYTES) {
      throw new ReceiptScanError(
        "FILE_TOO_LARGE",
        "PDF is larger than 4 MB. Upload a smaller PDF or screenshot.",
      );
    }
    return { imageBase64: await blobToBase64(file), mimeType };
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new ReceiptScanError(
      "FILE_TOO_LARGE",
      "Image is too large to process. Try a file under 20 MB.",
    );
  }

  const jpegBlob = await resizeImageToJpeg(file);
  if (jpegBlob.size > MAX_ENCODED_BYTES) {
    throw new ReceiptScanError(
      "FILE_TOO_LARGE",
      "Processed image still exceeds 4 MB. Try cropping the receipt.",
    );
  }

  return { imageBase64: await blobToBase64(jpegBlob), mimeType: "image/jpeg" };
};

export const scanReceipt = async (
  file: File,
  signal?: AbortSignal,
): Promise<ReceiptDraft> => {
  const payload = await preparePayload(file);

  const response = await fetch(SCAN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  const data = (await response.json().catch(() => null)) as
    | ReceiptScanApiResponse
    | { error?: string }
    | null;

  if (!response.ok) {
    const message =
      data && "error" in data && typeof data.error === "string"
        ? data.error
        : "Receipt scan failed. You can enter the details manually.";
    throw new ReceiptScanError("REQUEST_FAILED", message);
  }

  if (!data || !("isReceipt" in data)) {
    throw new ReceiptScanError(
      "REQUEST_FAILED",
      "Unexpected response from receipt scanner.",
    );
  }

  if (!data.isReceipt) {
    throw new ReceiptScanError(
      "NOT_A_RECEIPT",
      "Could not detect a readable receipt or invoice. Try a clearer photo or enter manually.",
    );
  }

  return {
    description: data.description,
    amount: data.amount,
    date: data.date,
    category: data.category,
  };
};

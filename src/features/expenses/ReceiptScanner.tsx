import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { Button } from "../../ui/Button";
import {
  FILE_INPUT_ACCEPT,
  ReceiptScanError,
  scanReceipt,
  type ReceiptDraft,
} from "../../utils/receiptScanner";
import { cx } from "../../utils/helpers";

type ScanStatus =
  | { type: "idle" }
  | { type: "scanning"; fileName: string }
  | { type: "success"; message: string }
  | { type: "error"; message: string };

const STATUS_CLASS: Record<Exclude<ScanStatus["type"], "idle">, string> = {
  error: "text-rose-600 dark:text-rose-400",
  success: "text-emerald-700 dark:text-emerald-400",
  scanning: "truncate text-slate-500 dark:text-slate-400",
};

interface ReceiptScannerProps {
  onScanSuccess: (draft: ReceiptDraft) => void;
}

const summarizeDraft = (draft: ReceiptDraft): string => {
  const filled: string[] = [];
  if (draft.description) filled.push("description");
  if (draft.amount !== null) filled.push("amount");
  if (draft.date) filled.push("date");
  if (draft.category) filled.push("category");
  return filled.length > 0
    ? `Filled ${filled.join(", ")}. Review before saving.`
    : "No fields could be extracted. Enter details manually.";
};

export function ReceiptScanner({ onScanSuccess }: ReceiptScannerProps) {
  const [status, setStatus] = useState<ScanStatus>({ type: "idle" });
  const [isDragging, setIsDragging] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const isScanning = status.type === "scanning";

  const processFile = async (file: File) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus({ type: "scanning", fileName: file.name });

    try {
      const draft = await scanReceipt(file, controller.signal);
      if (controller.signal.aborted) return;

      onScanSuccess(draft);
      setStatus({ type: "success", message: summarizeDraft(draft) });
    } catch (error) {
      if (controller.signal.aborted) return;

      const message =
        error instanceof ReceiptScanError
          ? error.message
          : "Could not scan receipt. You can enter the details manually.";
      setStatus({ type: "error", message });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    processFile(file);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus({ type: "idle" });
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isScanning && !isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isScanning) return;

    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    processFile(file);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cx(
        "rounded-xl border border-dashed p-3 transition-colors duration-150",
        isDragging
          ? "border-slate-500 bg-slate-100/80 dark:border-slate-400 dark:bg-slate-800/70"
          : "border-slate-300/90 bg-slate-50/70 dark:border-slate-700/80 dark:bg-slate-900/40",
      )}
    >
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleInputChange}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept={FILE_INPUT_ACCEPT}
        onChange={handleInputChange}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Scan receipt or invoice
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="hidden md:inline">Drop a file or upload. </span>
            JPG, PNG, WebP, or PDF (PDF max 4 MB).
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isScanning ? (
            <Button variant="ghost" size="sm" onClick={handleCancel}>
              Cancel
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="md:hidden"
              onClick={() => cameraInputRef.current?.click()}
            >
              Take photo
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            isLoading={isScanning}
            onClick={() => fileInputRef.current?.click()}
          >
            {isScanning ? "Scanning..." : "Upload file"}
          </Button>
        </div>
      </div>

      {status.type !== "idle" && (
        <p
          key={status.type}
          role={status.type === "error" ? "alert" : "status"}
          className={cx("mt-2 text-xs", STATUS_CLASS[status.type])}
        >
          {status.type === "scanning"
            ? `Reading ${status.fileName}...`
            : status.message}
        </p>
      )}
    </div>
  );
}

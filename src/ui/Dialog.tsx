import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cx } from "../utils/helpers";
import { Button } from "./Button";

const MODAL_SIZES = {
  sm: "md:max-w-sm",
  md: "md:max-w-lg",
  lg: "md:max-w-2xl",
} as const;

//Slow drag
const SWIPE_DISTANCE_PX = 100;

//Quick flick
const SWIPE_MIN_VELOCITY_PX = 30;
const SWIPE_VELOCITY_THRESHOLD = 0.4;

interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: keyof typeof MODAL_SIZES;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

interface DialogPanelProps extends Omit<DialogProps, "isOpen"> {
  titleId: string;
  descId: string;
}

function DialogPanel({
  title,
  description,
  size = "md",
  footer,
  children,
  className,
  titleId,
  descId,
  onClose,
}: DialogPanelProps) {
  const [entered, setEntered] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef(0);

  useEffect(() => {
    let innerFrameId = 0;
    const outerFrameId = requestAnimationFrame(() => {
      innerFrameId = requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      cancelAnimationFrame(outerFrameId);
      cancelAnimationFrame(innerFrameId);
    };
  }, []);

  const handleGrabPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = performance.now();
    setIsDragging(true);
  };

  const handleGrabPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    setDragY(Math.max(0, e.clientY - dragStartYRef.current));
  };

  const handleGrabPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = Math.max(0, e.clientY - dragStartYRef.current);
    const elapsed = Math.max(1, performance.now() - dragStartTimeRef.current);
    const velocity = deltaY / elapsed;

    dragStartYRef.current = null;
    setIsDragging(false);

    if (
      deltaY > SWIPE_DISTANCE_PX ||
      (deltaY > SWIPE_MIN_VELOCITY_PX && velocity > SWIPE_VELOCITY_THRESHOLD)
    ) {
      onClose();
    } else {
      setDragY(0);
    }
  };

  const handleGrabPointerCancel = () => {
    dragStartYRef.current = null;
    setIsDragging(false);
    setDragY(0);
  };

  return (
    <div
      style={dragY > 0 ? { translate: `0 ${dragY}px` } : undefined}
      className={cx(
        "flex flex-col w-full overflow-hidden bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800/80 shadow-xl dark:shadow-none",
        "max-h-[90dvh] rounded-t-2xl md:max-h-[85vh] md:rounded-2xl",
        MODAL_SIZES[size],
        !isDragging &&
          "motion-safe:transition-[opacity,translate,scale] duration-250 ease-out",
        entered
          ? "opacity-100 translate-y-0 md:scale-100"
          : "opacity-0 translate-y-full md:translate-y-0 md:scale-95",
        className,
      )}
    >
      {/* Sticky header */}
      <header className="shrink-0 px-5 pt-0 pb-3.5 md:pt-3">
        {/* Grab bar - Mobile only */}
        <div
          onPointerDown={handleGrabPointerDown}
          onPointerMove={handleGrabPointerMove}
          onPointerUp={handleGrabPointerUp}
          onPointerCancel={handleGrabPointerCancel}
          className="flex w-full cursor-grab touch-none justify-center py-3 active:cursor-grabbing md:hidden"
          aria-hidden="true"
        >
          <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        <div
          className={`flex ${description ? "items-start" : "items-center"} justify-between gap-3`}
        >
          <div className="min-w-0 space-y-0.5">
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            {description && (
              <p
                id={descId}
                className="text-xs text-slate-500 dark:text-slate-400"
              >
                {description}
              </p>
            )}
          </div>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <svg
              className="size-4.5"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M6 6l12 12M18 6 6 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </Button>
        </div>
      </header>

      {/* Scrollable body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4">
        {children}
      </div>

      {/* Optional sticky footer */}
      {footer && (
        <footer className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5">
          {footer}
        </footer>
      )}
    </div>
  );
}

export function Dialog({
  isOpen,
  onClose,
  title,
  description,
  size = "md",
  footer,
  children,
  className,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedDialogRef = useRef(false);
  const hadOpenPopoverRef = useRef(false);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        if (e.target !== dialogRef.current) return;
        e.preventDefault();
        onClose();
      }}
      onPointerDownCapture={() => {
        hadOpenPopoverRef.current = Boolean(
          dialogRef.current?.querySelector(":popover-open"),
        );
      }}
      onPointerDown={(e) => {
        pressedDialogRef.current =
          !hadOpenPopoverRef.current && e.target === dialogRef.current;
      }}
      onClick={(e) => {
        if (
          !hadOpenPopoverRef.current &&
          pressedDialogRef.current &&
          e.target === dialogRef.current
        ) {
          onClose();
        }
        pressedDialogRef.current = false;
        hadOpenPopoverRef.current = false;
      }}
      className="fixed inset-0 m-0 p-0 w-full h-full max-w-none max-h-none overflow-clip border-0 bg-transparent open:flex items-end justify-center md:items-center md:p-4 backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs motion-safe:backdrop:transition-opacity backdrop:duration-150 open:backdrop:opacity-100 starting:open:backdrop:opacity-0"
    >
      {isOpen && (
        <DialogPanel
          title={title}
          description={description}
          size={size}
          footer={footer}
          className={className}
          titleId={titleId}
          descId={descId}
          onClose={onClose}
        >
          {children}
        </DialogPanel>
      )}
    </dialog>
  );
}

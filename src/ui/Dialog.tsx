import {
  useEffect,
  useEffectEvent,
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

interface SwipeThreshold {
  distancePx: number;
  minVelocityPx: number;
  velocityThreshold: number;
}

const HEADER_SWIPE_THRESHOLD: SwipeThreshold = {
  distancePx: 100,
  minVelocityPx: 30,
  velocityThreshold: 0.4,
};

const BODY_SWIPE_THRESHOLD: SwipeThreshold = {
  distancePx: 120,
  minVelocityPx: 80,
  velocityThreshold: 0.65,
};

const BODY_TOP_COOLDOWN_MS = 250;
const DRAG_SLOP_PX = 6;

const HEADER_IGNORE_SELECTOR =
  "button, a, input, select, textarea, [role='button']";
const BODY_IGNORE_SELECTOR = `${HEADER_IGNORE_SELECTOR}, [role='radio'], [role='tab'], [role='switch'], [role='slider'], [contenteditable='true'], [data-no-sheet-drag]`;

const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

interface DragState {
  id: number;
  startX: number;
  startY: number;
  startTime: number;
  dragging: boolean;
}

function classifyDrag(dx: number, dy: number): "wait" | "cancel" | "drag" {
  if (Math.abs(dx) < DRAG_SLOP_PX && Math.abs(dy) < DRAG_SLOP_PX) return "wait";
  return dy <= 0 || Math.abs(dx) > Math.abs(dy) ? "cancel" : "drag";
}

function isDesktopViewport() {
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

function hasOpenPopover(el: HTMLElement | null) {
  return Boolean(el?.closest("dialog")?.querySelector(":popover-open"));
}

function shouldDismissDrag(
  deltaY: number,
  startTime: number,
  threshold: SwipeThreshold,
) {
  const elapsed = Math.max(1, performance.now() - startTime);
  const velocity = deltaY / elapsed;
  return (
    deltaY > threshold.distancePx ||
    (deltaY > threshold.minVelocityPx && velocity > threshold.velocityThreshold)
  );
}

function setPanelDragOffset(
  panel: HTMLDivElement | null,
  deltaY: number | null,
) {
  if (!panel) return;
  if (deltaY === null) {
    panel.style.transition = "";
    panel.style.translate = "";
    return;
  }
  panel.style.transition = "none";
  panel.style.translate = `0 ${deltaY}px`;
}

interface SavedBodyStyles {
  position: string;
  top: string;
  left: string;
  right: string;
  paddingRight: string;
}

let openDialogCount = 0;
let savedScrollX = 0;
let savedScrollY = 0;
let previousBodyStyles: SavedBodyStyles | null = null;

function lockBodyScroll() {
  if (openDialogCount === 0) {
    const body = document.body;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    savedScrollX = window.scrollX;
    savedScrollY = window.scrollY;
    previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      paddingRight: body.style.paddingRight,
    };

    if (scrollbarWidth > 0) {
      const currentPaddingRight =
        Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${currentPaddingRight + scrollbarWidth}px`;
    }

    body.style.position = "fixed";
    body.style.top = savedScrollY === 0 ? "0px" : `-${savedScrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
  }

  openDialogCount += 1;
}

function unlockBodyScroll() {
  if (openDialogCount === 0) return;
  openDialogCount -= 1;

  if (openDialogCount === 0 && previousBodyStyles) {
    const body = document.body;
    const { position, top, left, right, paddingRight } = previousBodyStyles;
    previousBodyStyles = null;

    body.style.position = position;
    body.style.top = top;
    body.style.left = left;
    body.style.right = right;
    body.style.paddingRight = paddingRight;

    window.scrollTo(savedScrollX, savedScrollY);
  }
}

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

  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const headerDragRef = useRef<DragState | null>(null);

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

  const finishDrag = (
    deltaY: number,
    startTime: number,
    threshold: SwipeThreshold,
  ) => {
    if (shouldDismissDrag(deltaY, startTime, threshold)) {
      onClose();
    } else {
      setPanelDragOffset(panelRef.current, null);
    }
  };

  const onBodyDragEnd = useEffectEvent((deltaY: number, startTime: number) => {
    finishDrag(deltaY, startTime, BODY_SWIPE_THRESHOLD);
  });

  useEffect(() => {
    const panelEl = panelRef.current;
    const bodyEl = bodyRef.current;
    if (!panelEl || !bodyEl) return;

    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    let wasScrolled = false;
    let reachedTopAt: number | null = null;
    let bodyAc: AbortController | null = null;
    let touchMoveAttached = false;
    let touchDrag: DragState | null = null;

    const clearTouchDrag = () => {
      if (touchDrag?.dragging) {
        setPanelDragOffset(panelEl, null);
      }
      touchDrag = null;
    };

    const handleTouchMove = (e: globalThis.TouchEvent) => {
      if (!touchDrag) return;
      if (e.touches.length !== 1) {
        clearTouchDrag();
        return;
      }

      const touch = Array.from(e.touches).find(
        (t) => t.identifier === touchDrag?.id,
      );
      if (!touch) return;

      const dx = touch.clientX - touchDrag.startX;
      const dy = touch.clientY - touchDrag.startY;

      if (!touchDrag.dragging) {
        const state = classifyDrag(dx, dy);
        if (state === "wait") return;
        if (state === "cancel" || bodyEl.scrollTop > 0) {
          clearTouchDrag();
          return;
        }
        touchDrag.dragging = true;
      }

      e.preventDefault();
      setPanelDragOffset(panelEl, Math.max(0, dy));
    };

    const syncTouchMoveListener = () => {
      const isAtTop = bodyEl.scrollTop <= 0;
      if (isAtTop && wasScrolled) {
        reachedTopAt = performance.now();
      }
      wasScrolled = !isAtTop;

      if (isAtTop === touchMoveAttached) return;

      if (isAtTop) {
        if (!bodyAc) return;
        bodyEl.addEventListener("touchmove", handleTouchMove, {
          passive: false,
          signal: bodyAc.signal,
        });
      } else {
        bodyEl.removeEventListener("touchmove", handleTouchMove);
      }
      touchMoveAttached = isAtTop;
    };

    function handleTouchEnd(e: globalThis.TouchEvent) {
      if (!touchDrag) return;
      const current = touchDrag;
      touchDrag = null;

      if (!current.dragging) return;

      const touch = Array.from(e.changedTouches).find(
        (t) => t.identifier === current.id,
      );
      const deltaY = touch ? Math.max(0, touch.clientY - current.startY) : 0;

      onBodyDragEnd(deltaY, current.startTime);
    }

    const handleTouchStart = (e: globalThis.TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (bodyEl.scrollTop > 0 || hasOpenPopover(panelEl)) return;
      if (
        reachedTopAt !== null &&
        performance.now() - reachedTopAt < BODY_TOP_COOLDOWN_MS
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target?.closest(BODY_IGNORE_SELECTOR)) return;

      const touch = e.touches[0];
      touchDrag = {
        id: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: performance.now(),
        dragging: false,
      };
    };

    const attachBodyListeners = () => {
      if (bodyAc) return;
      bodyAc = new AbortController();
      const { signal } = bodyAc;

      wasScrolled = bodyEl.scrollTop > 0;
      reachedTopAt = null;
      syncTouchMoveListener();
      bodyEl.addEventListener("touchstart", handleTouchStart, {
        passive: true,
        signal,
      });
      bodyEl.addEventListener("touchend", handleTouchEnd, {
        passive: true,
        signal,
      });
      bodyEl.addEventListener("touchcancel", clearTouchDrag, {
        passive: true,
        signal,
      });
      bodyEl.addEventListener("scroll", syncTouchMoveListener, {
        passive: true,
        signal,
      });
    };

    const detachBodyListeners = () => {
      if (!bodyAc) return;
      clearTouchDrag();
      bodyAc.abort();
      bodyAc = null;
      touchMoveAttached = false;
    };

    const handleMediaChange = (e: MediaQueryListEvent) =>
      e.matches ? detachBodyListeners() : attachBodyListeners();

    if (!mql.matches) {
      attachBodyListeners();
    }
    mql.addEventListener("change", handleMediaChange);

    return () => {
      mql.removeEventListener("change", handleMediaChange);
      detachBodyListeners();
    };
  }, []);

  const handleHeaderPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (isDesktopViewport()) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (hasOpenPopover(panelRef.current)) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest(HEADER_IGNORE_SELECTOR)) return;

    headerDragRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      dragging: false,
    };
  };

  const handleHeaderPointerMove = (e: PointerEvent<HTMLElement>) => {
    const drag = headerDragRef.current;
    if (!drag || drag.id !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.dragging) {
      const state = classifyDrag(dx, dy);
      if (state === "wait") return;
      if (state === "cancel") {
        headerDragRef.current = null;
        return;
      }
      drag.dragging = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    setPanelDragOffset(panelRef.current, Math.max(0, dy));
  };

  const endHeaderDrag = (e: PointerEvent<HTMLElement>, commit: boolean) => {
    const drag = headerDragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    headerDragRef.current = null;
    if (!drag.dragging) return;

    if (commit) {
      finishDrag(
        Math.max(0, e.clientY - drag.startY),
        drag.startTime,
        HEADER_SWIPE_THRESHOLD,
      );
    } else {
      setPanelDragOffset(panelRef.current, null);
    }
  };

  return (
    <div
      ref={panelRef}
      className={cx(
        "flex flex-col w-full overflow-hidden bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800/80 shadow-xl dark:shadow-none",
        "max-h-[90dvh] rounded-t-2xl md:max-h-[85vh] md:rounded-2xl",
        MODAL_SIZES[size],
        "motion-safe:transition-[opacity,translate,scale] duration-250 ease-out",
        entered
          ? "opacity-100 translate-y-0 md:scale-100"
          : "opacity-0 translate-y-full md:translate-y-0 md:scale-95",
        className,
      )}
    >
      {/* Sticky header */}
      <header
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={(e) => endHeaderDrag(e, true)}
        onPointerCancel={(e) => endHeaderDrag(e, false)}
        className="shrink-0 touch-none px-5 pt-0 pb-3.5 md:touch-auto md:pt-3"
      >
        {/* Grab bar - Mobile only */}
        <div
          className="flex w-full cursor-grab justify-center py-3 active:cursor-grabbing md:hidden"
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
      <div
        ref={bodyRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4"
      >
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
    if (!dialog || !isOpen) return;

    if (!dialog.open) {
      dialog.showModal();
    }
    lockBodyScroll();

    return () => {
      if (dialog.open) {
        dialog.close();
      }
      unlockBodyScroll();
    };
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
        hadOpenPopoverRef.current = hasOpenPopover(dialogRef.current);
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
      className="fixed inset-0 m-0 p-0 w-full h-full max-w-none max-h-none overflow-clip overscroll-none border-0 bg-transparent open:flex items-end justify-center md:items-center md:p-4 backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs motion-safe:backdrop:transition-opacity backdrop:duration-150 open:backdrop:opacity-100 starting:open:backdrop:opacity-0"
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

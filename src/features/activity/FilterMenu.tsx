import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ToggleEvent,
} from "react";
import { Dialog } from "../../ui/Dialog";
import { observePopoverPosition, positionPopover } from "../../utils/popover";
import { cx } from "../../utils/helpers";

interface FilterMenuProps {
  label: string;
  title: string;
  isDesktop: boolean;
  activeLabel?: string;
  activeIcon?: ReactNode;
  badgeCount?: number;
  onClear?: () => void;
  disabled?: boolean;
  disabledTitle?: string;
  menuMinWidth?: number;
  popoverClassName?: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}

export function FilterMenu({
  label,
  title,
  isDesktop,
  activeLabel,
  activeIcon,
  badgeCount = 0,
  onClear,
  disabled = false,
  disabledTitle,
  menuMinWidth = 180,
  popoverClassName,
  className,
  children,
}: FilterMenuProps) {
  const [openMode, setOpenMode] = useState<"desktop" | "mobile" | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const wasOpenOnPointerDownRef = useRef(false);
  const returnFocusOnCloseRef = useRef(false);
  const hadFocusOnCloseRef = useRef(false);
  const menuId = useId();

  const isOpen = isDesktop ? openMode === "desktop" : openMode === "mobile";
  const isActive = !disabled && (activeLabel !== undefined || badgeCount > 0);
  const showClear =
    !disabled && activeLabel !== undefined && onClear !== undefined;

  const close = () => setOpenMode(null);

  useLayoutEffect(() => {
    if (!isDesktop) return;
    const popover = popoverRef.current;
    if (!popover) return;

    if (openMode === "desktop" && !disabled) {
      if (!popover.matches(":popover-open")) {
        popover.showPopover();
      }
      positionPopover(triggerRef.current, popover, menuMinWidth);
    } else if (popover.matches(":popover-open")) {
      returnFocusOnCloseRef.current = !disabled;
      popover.hidePopover();
    }
  }, [isDesktop, openMode, disabled, menuMinWidth]);

  useEffect(() => {
    if (!isDesktop || !isOpen || disabled) return;

    return observePopoverPosition(
      triggerRef.current,
      popoverRef.current,
      menuMinWidth,
    );
  }, [isDesktop, isOpen, disabled, menuMinWidth]);

  const handleTriggerPointerDown = () => {
    if (!isDesktop) return;
    wasOpenOnPointerDownRef.current = Boolean(
      popoverRef.current?.matches(":popover-open"),
    );
  };

  const handleTriggerClick = () => {
    if (disabled) return;

    if (isDesktop) {
      const wasOpenOnPointerDown = wasOpenOnPointerDownRef.current;
      wasOpenOnPointerDownRef.current = false;
      if (wasOpenOnPointerDown) {
        setOpenMode(null);
        return;
      }
      setOpenMode((prev) => (prev === "desktop" ? null : "desktop"));
      return;
    }

    setOpenMode("mobile");
  };

  const handlePopoverBeforeToggle = (e: ToggleEvent<HTMLDivElement>) => {
    if (e.newState === "open") {
      returnFocusOnCloseRef.current = false;
      hadFocusOnCloseRef.current = false;
      return;
    }

    const active = document.activeElement;
    hadFocusOnCloseRef.current =
      Boolean(popoverRef.current?.contains(active)) ||
      active === document.body ||
      active === null;
  };

  const handlePopoverToggle = (e: ToggleEvent<HTMLDivElement>) => {
    const nextOpen = e.newState === "open";
    setOpenMode(nextOpen ? "desktop" : null);

    if (nextOpen) return;

    const shouldRestore = returnFocusOnCloseRef.current;
    const hadFocus = hadFocusOnCloseRef.current;
    returnFocusOnCloseRef.current = false;
    hadFocusOnCloseRef.current = false;

    const active = document.activeElement;
    if (
      !disabled &&
      (shouldRestore ||
        (hadFocus &&
          (active === document.body ||
            active === null ||
            active.tagName === "DIALOG" ||
            popoverRef.current?.contains(active))))
    ) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  };

  return (
    <div
      title={disabled ? disabledTitle : undefined}
      className={cx(
        "inline-flex min-w-0 min-h-9 items-center rounded-xl border text-xs font-medium transition-colors md:min-h-7.5 md:rounded-lg",
        isActive
          ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
          : "border-slate-300/90 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-600",
        disabled && "opacity-50",
        className,
      )}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onPointerDown={handleTriggerPointerDown}
        onClick={handleTriggerClick}
        className={cx(
          "inline-flex min-w-0 min-h-8.5 items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 md:min-h-7",
          showClear
            ? "rounded-l-xl pl-2.5 pr-1 md:rounded-l-lg"
            : "rounded-xl px-3 md:rounded-lg md:px-2.5",
        )}
      >
        {activeLabel !== undefined && !disabled ? (
          <>
            {activeIcon && (
              <span
                className="grid shrink-0 place-items-center [&_svg]:size-4"
                aria-hidden="true"
              >
                {activeIcon}
              </span>
            )}
            <span className="max-w-36 truncate">{activeLabel}</span>
          </>
        ) : (
          <>
            <span className="truncate">{label}</span>
            {badgeCount > 0 ? (
              <span className="inline-flex min-w-4 shrink-0 items-center justify-center rounded-full bg-white/20 px-1 py-0.5 font-mono text-[10px] leading-none dark:bg-slate-900/20">
                {badgeCount}
              </span>
            ) : (
              <svg
                className={cx(
                  "size-3.5 shrink-0 text-slate-400 transition-transform duration-150",
                  isOpen && "rotate-180",
                )}
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="m6 8 4 4 4-4"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </>
        )}
      </button>

      {showClear && (
        <button
          type="button"
          onClick={() => {
            if (isOpen) close();
            onClear();
          }}
          aria-label={`Clear ${label} filter`}
          className="mr-1 inline-flex size-6.5 shrink-0 items-center justify-center rounded-lg text-current/75 transition-colors hover:bg-white/20 hover:text-current dark:hover:bg-slate-900/15 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 md:mr-0.75 md:size-5.5 md:rounded-md"
        >
          <svg
            className="size-3.5"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="m4.5 4.5 7 7M11.5 4.5l-7 7"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}

      {isDesktop ? (
        <div
          ref={popoverRef}
          id={menuId}
          popover="auto"
          role="dialog"
          aria-label={title}
          onBeforeToggle={handlePopoverBeforeToggle}
          onToggle={handlePopoverToggle}
          className={cx(
            "fixed inset-auto m-0 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-lg focus:outline-none dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-100 dark:shadow-2xl",
            popoverClassName,
          )}
        >
          {isOpen && children(close)}
        </div>
      ) : (
        <Dialog isOpen={isOpen} onClose={close} title={title}>
          <div id={menuId}>{isOpen && children(close)}</div>
        </Dialog>
      )}
    </div>
  );
}

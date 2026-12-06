import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type ToggleEvent,
} from "react";
import { cx } from "../utils/helpers";

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
  badge?: string;
  description?: string;
}

interface DropdownProps<T extends string = string> {
  options: readonly DropdownOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  error?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  menuMinWidth?: number;
  className?: string;
  triggerClassName?: string;
  renderTriggerContent?: (
    selected: DropdownOption<T> | undefined,
    isOpen: boolean,
  ) => ReactNode;
}

const positionDropdownMenu = (
  trigger: HTMLButtonElement | null,
  menu: HTMLUListElement | null,
  menuMinWidth?: number,
) => {
  if (!trigger || !menu) return;

  const triggerRect = trigger.getBoundingClientRect();
  const minW = Math.max(triggerRect.width, menuMinWidth ?? 0);
  menu.style.minWidth = `${minW}px`;

  const menuRect = menu.getBoundingClientRect();
  const vv = window.visualViewport;
  const vpLeft = vv ? vv.offsetLeft : 0;
  const vpTop = vv ? vv.offsetTop : 0;
  const vpRight = vpLeft + (vv ? vv.width : window.innerWidth);
  const vpBottom = vpTop + (vv ? vv.height : window.innerHeight);

  const gap = 6;
  const edgePadding = 8;
  const minTop = vpTop + edgePadding;
  const maxTop = Math.max(minTop, vpBottom - menuRect.height - edgePadding);

  const spaceBelow = vpBottom - triggerRect.bottom - gap - edgePadding;
  const spaceAbove = triggerRect.top - vpTop - gap - edgePadding;
  const openAbove = spaceBelow < menuRect.height && spaceAbove > spaceBelow;

  const top = openAbove
    ? Math.max(minTop, triggerRect.top - menuRect.height - gap)
    : Math.min(Math.max(minTop, triggerRect.bottom + gap), maxTop);

  const renderedWidth = Math.max(minW, menuRect.width);
  const minLeft = vpLeft + edgePadding;
  const maxLeft = Math.max(minLeft, vpRight - renderedWidth - edgePadding);
  const left = Math.min(Math.max(minLeft, triggerRect.left), maxLeft);

  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
};

export function Dropdown<T extends string = string>({
  options,
  value,
  onChange,
  label,
  error,
  placeholder,
  ariaLabel,
  disabled = false,
  menuMinWidth,
  className,
  triggerClassName,
  renderTriggerContent,
}: DropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const returnFocusOnCloseRef = useRef(false);
  const hadFocusOnCloseRef = useRef(false);
  const wasOpenOnPointerDownRef = useRef(false);

  const baseId = useId();
  const triggerId = `${baseId}-trigger`;
  const labelId = `${baseId}-label`;
  const listboxId = `${baseId}-listbox`;
  const errorId = `${baseId}-error`;

  const selectedIndex = options.findIndex((opt) => opt.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const clampedActiveIndex =
    options.length === 0 ? -1 : Math.min(activeIndex, options.length - 1);

  useEffect(() => {
    if (!isOpen) return;

    if (disabled) {
      returnFocusOnCloseRef.current = false;
      menuRef.current?.hidePopover();
      return;
    }

    const handleViewportChange = () =>
      positionDropdownMenu(triggerRef.current, menuRef.current, menuMinWidth);
    const vv = window.visualViewport;

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    vv?.addEventListener("resize", handleViewportChange);
    vv?.addEventListener("scroll", handleViewportChange);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      vv?.removeEventListener("resize", handleViewportChange);
      vv?.removeEventListener("scroll", handleViewportChange);
    };
  }, [isOpen, disabled, menuMinWidth]);

  const scrollOptionIntoView = (index: number) => {
    document
      .getElementById(`${listboxId}-opt-${index}`)
      ?.scrollIntoView({ block: "nearest" });
  };

  const openMenu = (initialIndex?: number) => {
    if (disabled || options.length === 0) return;
    const nextIndex = initialIndex ?? (selectedIndex >= 0 ? selectedIndex : 0);
    setActiveIndex(nextIndex);
    menuRef.current?.showPopover();
    positionDropdownMenu(triggerRef.current, menuRef.current, menuMinWidth);
    scrollOptionIntoView(nextIndex);
    menuRef.current?.focus({ preventScroll: true });
  };

  const closeMenu = (restoreFocus: boolean) => {
    returnFocusOnCloseRef.current = restoreFocus;
    menuRef.current?.hidePopover();
  };

  const selectOption = (optionValue: T) => {
    if (disabled) return;
    onChange(optionValue);
    closeMenu(true);
  };

  const handleBeforeToggle = (e: ToggleEvent<HTMLUListElement>) => {
    const nextOpen = e.newState === "open";
    setIsOpen(nextOpen);

    if (nextOpen) {
      returnFocusOnCloseRef.current = false;
      hadFocusOnCloseRef.current = false;
      return;
    }

    const active = document.activeElement;
    hadFocusOnCloseRef.current =
      Boolean(menuRef.current?.contains(active)) ||
      active === document.body ||
      active === null;
  };

  const handleToggle = (e: ToggleEvent<HTMLUListElement>) => {
    const nextOpen = e.newState === "open";
    setIsOpen(nextOpen);

    if (nextOpen) {
      if (!menuRef.current?.contains(document.activeElement)) {
        menuRef.current?.focus({ preventScroll: true });
      }
      return;
    }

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
            menuRef.current?.contains(active))))
    ) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  };

  const handleTriggerPointerDown = () => {
    wasOpenOnPointerDownRef.current = Boolean(
      menuRef.current?.matches(":popover-open"),
    );
  };

  const handleTriggerClick = () => {
    const isCurrentlyOpen = Boolean(menuRef.current?.matches(":popover-open"));
    const wasOpenOnPointerDown = wasOpenOnPointerDownRef.current;
    wasOpenOnPointerDownRef.current = false;

    if (isCurrentlyOpen) {
      closeMenu(true);
      return;
    }

    if (wasOpenOnPointerDown) {
      return;
    }

    openMenu();
  };

  const handleTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      openMenu(selectedIndex >= 0 ? selectedIndex : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openMenu(selectedIndex >= 0 ? selectedIndex : options.length - 1);
    } else if (
      e.key === "Escape" &&
      menuRef.current?.matches(":popover-open")
    ) {
      e.preventDefault();
      closeMenu(true);
    }
  };

  const handleListboxKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (disabled || options.length === 0) return;

    switch (e.key) {
      case "ArrowDown": {
        e.preventDefault();
        const nextIndex = (clampedActiveIndex + 1) % options.length;
        setActiveIndex(nextIndex);
        scrollOptionIntoView(nextIndex);
        break;
      }
      case "ArrowUp": {
        e.preventDefault();
        const nextIndex =
          (clampedActiveIndex - 1 + options.length) % options.length;
        setActiveIndex(nextIndex);
        scrollOptionIntoView(nextIndex);
        break;
      }
      case "Home": {
        e.preventDefault();
        setActiveIndex(0);
        scrollOptionIntoView(0);
        break;
      }
      case "End": {
        e.preventDefault();
        const nextIndex = options.length - 1;
        setActiveIndex(nextIndex);
        scrollOptionIntoView(nextIndex);
        break;
      }
      case "Enter":
      case " ": {
        e.preventDefault();
        const option = options[clampedActiveIndex];
        if (option) selectOption(option.value);
        break;
      }
      case "Tab": {
        triggerRef.current?.focus({ preventScroll: true });
        closeMenu(false);
        break;
      }
      case "Escape": {
        e.preventDefault();
        closeMenu(true);
        break;
      }
    }
  };

  const activeOptionId =
    isOpen && options[clampedActiveIndex]
      ? `${listboxId}-opt-${clampedActiveIndex}`
      : undefined;

  return (
    <div className={cx((label || error) && "flex flex-col gap-1.5", className)}>
      {label && (
        <label
          htmlFor={triggerId}
          id={labelId}
          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-labelledby={label ? `${labelId} ${triggerId}` : undefined}
        aria-label={!label ? ariaLabel : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onPointerDown={handleTriggerPointerDown}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className={cx(
          "transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none",
          triggerClassName,
          triggerClassName === undefined &&
            "flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm bg-white text-slate-900 dark:bg-slate-950/60 dark:text-slate-100",
          triggerClassName === undefined &&
            (error
              ? "border-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500/20 dark:border-rose-500/80"
              : "border-slate-300/90 hover:border-slate-400 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/20 dark:border-slate-700/80 dark:hover:border-slate-600 dark:focus-visible:border-blue-400"),
        )}
      >
        {renderTriggerContent ? (
          renderTriggerContent(selected, isOpen)
        ) : (
          <>
            <span className="flex min-w-0 items-center gap-2">
              {selected?.icon && (
                <span className="grid shrink-0 place-items-center [&_svg]:size-4">
                  {selected.icon}
                </span>
              )}
              <span
                className={cx(
                  "truncate",
                  !selected && "text-slate-400 dark:text-slate-500",
                )}
              >
                {selected ? selected.label : placeholder}
              </span>
              {selected?.badge && (
                <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                  {selected.badge}
                </span>
              )}
            </span>

            <svg
              className={cx(
                "size-4 shrink-0 text-slate-400 transition-transform duration-150",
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
          </>
        )}
      </button>

      <ul
        ref={menuRef}
        id={listboxId}
        popover="auto"
        role="listbox"
        tabIndex={-1}
        aria-labelledby={label ? labelId : triggerId}
        aria-activedescendant={activeOptionId}
        onBeforeToggle={handleBeforeToggle}
        onToggle={handleToggle}
        onKeyDown={handleListboxKeyDown}
        className="fixed inset-auto m-0 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 text-slate-900 shadow-lg focus:outline-none dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-100 dark:shadow-2xl"
      >
        {options.map((option, index) => {
          const isSelected = option.value === value;
          const isActive = index === clampedActiveIndex;

          return (
            <li
              key={option.value}
              id={`${listboxId}-opt-${index}`}
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => selectOption(option.value)}
              className={cx(
                "flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm select-none transition-colors",
                isActive && "bg-slate-100 dark:bg-slate-800/80",
                isSelected && "font-medium text-blue-600 dark:text-blue-400",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {option.icon && (
                  <span
                    className="grid shrink-0 place-items-center [&_svg]:size-4"
                    aria-hidden="true"
                  >
                    {option.icon}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate">{option.label}</span>
                  {option.description && (
                    <span className="block truncate text-xs font-normal text-slate-500 dark:text-slate-400">
                      {option.description}
                    </span>
                  )}
                </span>
                {option.badge && (
                  <span className="shrink-0 text-xs font-normal text-slate-500 dark:text-slate-400">
                    {option.badge}
                  </span>
                )}
              </span>

              {isSelected && (
                <svg
                  className="size-4 shrink-0 text-blue-600 dark:text-blue-400"
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="m5 10.5 3.2 3.2L15 7"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </li>
          );
        })}
      </ul>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}

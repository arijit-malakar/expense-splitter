export const positionPopover = (
  trigger: HTMLElement | null,
  menu: HTMLElement | null,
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

export const observePopoverPosition = (
  trigger: HTMLElement | null,
  menu: HTMLElement | null,
  menuMinWidth?: number,
): (() => void) => {
  let frameId: number | null = null;

  const scheduleUpdate = () => {
    if (frameId !== null) return;
    frameId = requestAnimationFrame(() => {
      frameId = null;
      positionPopover(trigger, menu, menuMinWidth);
    });
  };

  const vv = window.visualViewport;
  window.addEventListener("resize", scheduleUpdate);
  window.addEventListener("scroll", scheduleUpdate, true);
  vv?.addEventListener("resize", scheduleUpdate);
  vv?.addEventListener("scroll", scheduleUpdate);

  return () => {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
    }
    window.removeEventListener("resize", scheduleUpdate);
    window.removeEventListener("scroll", scheduleUpdate, true);
    vv?.removeEventListener("resize", scheduleUpdate);
    vv?.removeEventListener("scroll", scheduleUpdate);
  };
};

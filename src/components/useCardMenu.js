import { useCallback, useRef, useState } from "react";

export function useCardMenu(locked = false) {
  const trigger = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const open = (event, itemId) => {
    event.preventDefault();
    if (locked) return;
    const source = trigger.current ?? event.currentTarget;
    const rect = source.getBoundingClientRect();
    const pointer = event.type === "contextmenu" && (event.clientX || event.clientY);
    setAnchor({
      trigger: source,
      itemId,
      x: pointer ? event.clientX : rect.left,
      y: pointer ? event.clientY : rect.bottom + 4,
    });
  };
  const close = useCallback(restore => {
    setAnchor(null);
    if (restore) requestAnimationFrame(() => anchor?.trigger.focus({ preventScroll: true }));
  }, [anchor]);
  return {
    anchor,
    open,
    close,
    cardProps: {
      onContextMenu: open,
      onKeyDown: event => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) open(event);
      },
    },
    triggerProps: {
      ref: trigger,
      "aria-haspopup": "menu",
      "aria-expanded": !!anchor,
      disabled: locked,
      onClick: event => anchor ? close(true) : open(event),
    },
  };
}

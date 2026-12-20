import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./CardMenu.css";

export default function CardMenu({ anchor, onClose, className, label, role = "menu", portalTarget, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const menu = ref.current;
    const position = () => {
      const { width, height } = menu.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(anchor.x, window.innerWidth - width - 8)) + "px";
      menu.style.top = Math.max(8, Math.min(anchor.y, window.innerHeight - height - 8)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    menu.scrollTop = 0;
    const input = menu.querySelector("input");
    if (input) input.select();
    else menu.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [anchor, label, role]);

  useEffect(() => {
    const close = () => onClose(false);
    const outside = event => {
      if (!ref.current?.contains(event.target) && !anchor.trigger.contains(event.target)) close();
    };
    const listeners = new AbortController();
    const { signal } = listeners;
    document.addEventListener("pointerdown", outside, { signal });
    document.addEventListener("focusin", outside, { signal });
    document.addEventListener("scroll", outside, { capture: true, signal });
    window.addEventListener("resize", close, { signal });
    window.addEventListener("blur", close, { signal });
    return () => listeners.abort();
  }, [anchor, onClose]);

  const onKeyDown = event => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onClose(true);
    } else if (role === "menu" && ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const buttons = [...ref.current.querySelectorAll("button:not(:disabled)")];
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
        : (index + (event.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  };

  return createPortal(
    <div className={"card-menu " + className} ref={ref} aria-label={label}
      role={role}
      onPointerDown={event => event.stopPropagation()}
      onKeyDown={onKeyDown} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}>
      {children}
    </div>, portalTarget ?? document.body,
  );
}

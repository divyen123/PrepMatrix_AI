import { useLayoutEffect, useRef, useState } from "react";

export default function useBoardFullscreen() {
  const [expanded, setExpanded] = useState(false);
  const board = useRef(null);
  const button = useRef(null);
  useLayoutEffect(() => {
    if (!expanded) return;
    const dialog = board.current.closest("dialog");
    function close() {
      setExpanded(false);
      button.current?.focus();
    }
    function keydown(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    function cancel(event) {
      event.preventDefault();
      close();
    }
    document.addEventListener("keydown", keydown, true);
    dialog?.addEventListener("cancel", cancel);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      dialog?.removeEventListener("cancel", cancel);
    };
  }, [expanded]);
  return { expanded, board, button, toggle: () => setExpanded(value => !value) };
}

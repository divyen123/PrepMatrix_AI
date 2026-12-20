import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion as Motion } from "motion/react";
import { Ellipsis, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { MAX_LEARNING_NOTEBOOK_TITLE_LENGTH } from "../utils/learningNotebook.js";
import HoldButton from "./HoldButton";
import "./PreparationCard.css";

function CardActions({ anchor, title, pinned, locked, onClose, onDelete, onPin, onRename }) {
  const ref = useRef(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = value.trim().replace(/\s+/gu, " ");
  const disabled = busy || locked;
  const PinIcon = pinned ? PinOff : Pin;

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
    if (editing) menu.querySelector("input").select();
    else menu.querySelector("button")?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [anchor, editing]);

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

  async function run(action) {
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (result !== false) onClose(true);
    } catch (err) {
      setError(err.message || "Could not update this item. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const onKeyDown = event => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onClose(true);
    } else if (!editing && ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const buttons = [...ref.current.querySelectorAll("button")];
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
        : (index + (event.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  };

  return createPortal(
    <div className="preparation-actions" ref={ref} role={editing ? "dialog" : "menu"}
      aria-label={editing ? "Rename " + title : "Actions for " + title}
      onKeyDown={onKeyDown} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}>
      {editing ? (
        <form onSubmit={event => {
          event.preventDefault();
          if (name === title) onClose(true);
          else if (name) run(() => onRename(name));
        }}>
          <label>Rename
            <input aria-label="New name" maxLength={MAX_LEARNING_NOTEBOOK_TITLE_LENGTH} value={value}
              onChange={event => setValue(event.target.value)} disabled={disabled} required />
          </label>
          <div>
            <button type="button" onClick={() => onClose(true)}>Cancel</button>
            <button type="submit" className="primary-btn" disabled={disabled || !name}>{busy ? "Saving…" : "Save"}</button>
          </div>
        </form>
      ) : (
        <>
          {onRename && <button type="button" role="menuitem" disabled={disabled} onClick={() => setEditing(true)}>
            <Pencil size={15} />Rename
          </button>}
          {onPin && <button type="button" role="menuitem" disabled={disabled} onClick={() => run(onPin)}>
            <PinIcon size={15} />{pinned ? "Unpin from list" : "Pin in list"}
          </button>}
          {onDelete && <HoldButton role="menuitem" size="sm" radius={9} icon={<Trash2 size={15} />}
            backgroundColor="rgba(220,55,69,.1)" textColor="color-mix(in srgb, #ed4553 78%, var(--text))"
            doneLabel="Deleting…" disabled={disabled} onHold={() => run(onDelete)} />}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>, document.body,
  );
}

export default function PreparationCard({
  children, title, pinned, locked, onDelete, onPin, onRename, className, ...motion
}) {
  const trigger = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const open = event => {
    event.preventDefault();
    if (locked) return;
    const rect = trigger.current.getBoundingClientRect();
    const pointer = event.type === "contextmenu" && (event.clientX || event.clientY);
    setAnchor({
      trigger: trigger.current,
      x: pointer ? event.clientX : rect.left,
      y: pointer ? event.clientY : rect.bottom + 4,
    });
  };
  const close = restore => {
    setAnchor(null);
    if (restore) requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  };
  return (
    <Motion.article className={className + " preparation-card"} {...motion}
      onContextMenu={open} onKeyDown={event => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) open(event);
      }}>
      {children}
      <button className="preparation-more" type="button" ref={trigger} aria-label={"Actions for " + title}
        aria-haspopup="menu" aria-expanded={!!anchor} disabled={locked}
        onClick={event => anchor ? close(true) : open(event)}>
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {anchor && <CardActions anchor={anchor} title={title} pinned={pinned} locked={locked}
        onDelete={onDelete} onPin={onPin} onRename={onRename} onClose={close} />}
    </Motion.article>
  );
}

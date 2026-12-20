import { useState } from "react";
import CardMenu from "./CardMenu";
import { useCardMenu } from "./useCardMenu";
import { motion as Motion } from "motion/react";
import { Ellipsis, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { MAX_LEARNING_NOTEBOOK_TITLE_LENGTH } from "../utils/learningNotebook.js";
import HoldButton from "./HoldButton";
import "./PreparationCard.css";

function CardActions({ anchor, title, pinned, locked, onClose, onDelete, onPin, onRename }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = value.trim().replace(/\s+/gu, " ");
  const disabled = busy || locked;
  const PinIcon = pinned ? PinOff : Pin;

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

  return (
    <CardMenu className="preparation-actions" anchor={anchor} onClose={onClose}
      label={editing ? "Rename " + title : "Actions for " + title} role={editing ? "dialog" : "menu"}>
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
    </CardMenu>
  );
}

export default function PreparationCard({
  children, title, pinned, locked, onDelete, onPin, onRename, className, ...motion
}) {
  const { anchor, close, cardProps, triggerProps } = useCardMenu(locked);
  return (
    <Motion.article className={className + " preparation-card"} {...motion} {...cardProps}>
      {children}
      <button className="preparation-more" type="button" aria-label={"Actions for " + title} {...triggerProps}>
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {anchor && <CardActions anchor={anchor} title={title} pinned={pinned} locked={locked}
        onDelete={onDelete} onPin={onPin} onRename={onRename} onClose={close} />}
    </Motion.article>
  );
}

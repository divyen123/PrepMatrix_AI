import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { FileCheck2, Folder, LoaderCircle, NotebookPen } from "lucide-react";
import api from "../utils/apiClient";
import { isEditableShortcutTarget } from "../utils/appKeyboardShortcuts.js";
import { toast } from "../utils/toast";
import "./SelectionNoteButton.css";

function readSelection(scope) {
  const selection = window.getSelection();
  if (!scope || selection?.rangeCount !== 1 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!scope.contains(range.commonAncestorContainer)) return null;
  const endpoints = [range.startContainer, range.endContainer].map(node =>
    node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement,
  );
  if (isEditableShortcutTarget(document.activeElement) || endpoints.some(isEditableShortcutTarget)) return null;
  const text = selection.toString();
  if (!text.trim()) return null;
  return { range, text, requestId: crypto.randomUUID() };
}

function positionButton(button, range) {
  const rect = range.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft || 0;
  const top = viewport?.offsetTop || 0;
  const right = left + (viewport?.width || window.innerWidth);
  const bottom = top + (viewport?.height || window.innerHeight);
  const visible = rect.width && rect.height && rect.bottom > top && rect.top < bottom
    && rect.right > left && rect.left < right;
  button.style.visibility = visible ? "visible" : "hidden";
  if (!visible) return;

  const { width, height } = button.getBoundingClientRect();
  const x = rect.left + (rect.width - width) / 2;
  // Leave space for the native selection menu above and the drag handles below on touch devices.
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const above = rect.top - height - (touch ? 56 : 10);
  const below = rect.bottom + (touch ? 28 : 10);
  const y = above < top + 8 || (touch && below + height <= bottom - 8) ? below : above;
  button.style.left = Math.max(left + 8, Math.min(x, right - width - 8)) + "px";
  button.style.top = Math.max(top + 8, Math.min(y, bottom - height - 8)) + "px";
}

// Measure once, then let the compositor move the confirmation independently
// of the selection. The sidebar may be collapsed, offscreen or hidden.
function savedNotePosition(button) {
  if (!button?.isConnected || button.style.visibility === "hidden"
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const start = button.getBoundingClientRect();
  const left = start.left + start.width / 2;
  const top = start.top + start.height / 2;
  const target = document.querySelector('.sidebar-link[href="/notes"] .sidebar-link-icon')?.getBoundingClientRect();
  const visible = target?.width && target.left >= 0 && target.right <= window.innerWidth
    && target.top >= 0 && target.bottom <= window.innerHeight;
  if (!visible) return { left, top };
  return {
    left, top,
    "--note-travel-x": target.left + target.width / 2 - left + "px",
    "--note-travel-y": target.top + target.height / 2 - top + "px",
  };
}

export default function SelectionNoteButton({ scopeRef, academicProfileId }) {
  const [selection, setSelection] = useState(null);
  const [folders, setFolders] = useState([]);
  const [savingTo, setSavingTo] = useState(null);
  const saving = savingTo !== null;
  const [confirmation, setConfirmation] = useState(null);
  const buttonRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    let current = true;
    const refresh = () => {
      api.get("/api/notes/folders", { academicProfileId }).then(({ folders }) => {
        if (current) setFolders(folders || []);
      }).catch(() => {
        // Keep the default Notes action usable if the folder list is unavailable.
        if (current) setFolders([]);
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
    };
  }, [academicProfileId]);

  useEffect(() => {
    const update = () => {
      const next = readSelection(scopeRef.current);
      setSelection(previous => previous?.range === next?.range && previous?.text === next?.text
        ? previous : next);
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, [scopeRef]);

  useLayoutEffect(() => {
    if (!selection) return;
    const button = buttonRef.current;
    const position = () => positionButton(button, selection.range);
    const dismissOutside = event => {
      if (!button.contains(event.target)) setSelection(null);
    };
    const onKey = event => {
      if (event.key === "Escape") setSelection(null);
      if (event.key === "Tab" && !event.shiftKey && !event.defaultPrevented
        && !button.contains(document.activeElement) && button.style.visibility === "visible" && !saving) {
        event.preventDefault();
        button.querySelector("button")?.focus({ preventScroll: true });
      }
    };
    position();
    const listeners = new AbortController();
    const { signal } = listeners;
    document.addEventListener("pointerdown", dismissOutside, { signal });
    document.addEventListener("focusin", dismissOutside, { signal });
    document.addEventListener("keydown", onKey, { signal });
    document.addEventListener("scroll", position, { capture: true, signal });
    window.addEventListener("resize", position, { signal });
    window.visualViewport?.addEventListener("resize", position, { signal });
    window.visualViewport?.addEventListener("scroll", position, { signal });
    return () => listeners.abort();
  }, [selection, folders, saving]);

  if (!selection && !confirmation) return null;
  const save = async (folder, trigger) => {
    if (saving) return;
    setSavingTo(folder.id);
    try {
      const { text, requestId, range } = selection;
      const { noteId } = await api.post("/api/notes/selection", {
        text, requestId, ...(folder.id && { folderId: folder.id }),
      }, { academicProfileId });
      if (!noteId) throw new Error("Could not confirm the save. Try again.");
      const current = window.getSelection();
      if (current?.rangeCount && current.getRangeAt(0) === range) {
        const position = savedNotePosition(trigger);
        if (position) setConfirmation({ position, requestId });
        current.removeAllRanges();
      }
      setSelection(previous => previous === selection ? null : previous);
      toast.success(`Saved to ${folder.name}`, {
        actionLabel: "Open",
        onAction: () => navigate(`/notes?note=${encodeURIComponent(noteId)}`),
      });
    } catch (error) {
      if (folder.id && error?.status === 404) setFolders(current => current.filter(item => item.id !== folder.id));
      toast.error(error?.status ? error.message : "Could not save the selected text. Try again.");
    } finally {
      setSavingTo(null);
    }
  };
  return createPortal(
    <>
      {selection && (
        <div className="selection-note-menu" role="group" aria-label="Save selected text" ref={buttonRef}
          aria-busy={saving}>
          {[{ id: "", name: "Notes" }, ...folders].map(folder => {
            const Icon = folder.id ? Folder : NotebookPen;
            return (
              <button className="selection-note-button" type="button" key={folder.id}
                onPointerDown={event => event.preventDefault()} title={"Save to " + folder.name}
                disabled={saving} onClick={event => save(folder, event.currentTarget)}>
                <span className="selection-note-label" aria-hidden={savingTo === folder.id}>
                  <Icon size={14} aria-hidden="true" /><span>Save to {folder.name}</span>
                </span>
                {savingTo === folder.id && <span className="selection-note-label">
                  <LoaderCircle className="selection-note-spinner" size={14} aria-hidden="true" />Saving…
                </span>}
              </button>
            );
          })}
        </div>
      )}
      {confirmation && (
        <span key={confirmation.requestId} aria-hidden="true" style={confirmation.position}
          className={`selection-note-confirm${confirmation.position["--note-travel-x"] ? " to-sidebar" : ""}`}
          onAnimationEnd={() => setConfirmation(null)}>
          <FileCheck2 size={17} />
        </span>
      )}
    </>,
    document.body,
  );
}

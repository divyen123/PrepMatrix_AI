import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { NotebookPen } from "lucide-react";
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

export default function SelectionNoteButton({ scopeRef, academicProfileId }) {
  const [selection, setSelection] = useState(null);
  const [saving, setSaving] = useState(false);
  const buttonRef = useRef(null);
  const navigate = useNavigate();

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
        && document.activeElement !== button && button.style.visibility === "visible" && !saving) {
        event.preventDefault();
        button.focus({ preventScroll: true });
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
  }, [selection, saving]);

  if (!selection) return null;
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { text, requestId, range } = selection;
      const { noteId } = await api.post("/api/notes/selection", { text, requestId }, { academicProfileId });
      if (!noteId) throw new Error("Could not confirm the save. Try again.");
      const current = window.getSelection();
      if (current?.rangeCount && current.getRangeAt(0) === range) current.removeAllRanges();
      setSelection(previous => previous === selection ? null : previous);
      toast.success("Saved to Notes", {
        actionLabel: "Open",
        onAction: () => navigate(`/notes?note=${encodeURIComponent(noteId)}`),
      });
    } catch (error) {
      toast.error(error?.status ? error.message : "Could not save the selected text. Try again.");
    } finally {
      setSaving(false);
    }
  };
  return createPortal(
    <button className="selection-note-button" type="button" ref={buttonRef}
      disabled={saving} onPointerDown={event => event.preventDefault()} onClick={save}>
      <NotebookPen size={16} aria-hidden="true" />
      {saving ? "Saving…" : "Save to Notes"}
    </button>,
    document.body,
  );
}

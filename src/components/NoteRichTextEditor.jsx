import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  noteRichTextToPlainText,
  readNoteRichTextFromElement,
  sanitizeNoteLink,
  sanitizeNoteRichText,
  trimNoteRichText,
} from "../utils/noteRichText";
import { listAt, listEdits, listEnterEdits, offsetAfterEdits } from "../utils/noteLists";
import "./NoteRichTextEditor.css";

function appendFormattedText(root, segments) {
  for (const segment of segments) {
    let child = document.createTextNode(segment.text);
    const wrappers = [
      [segment.underline, "u"],
      [segment.italic, "em"],
      [segment.bold, "strong"],
      [Boolean(segment.href), "a"],
    ];
    for (const [enabled, tag] of wrappers) {
      if (!enabled) continue;
      const wrapper = document.createElement(tag);
      if (tag === "a") {
        wrapper.href = segment.href;
        wrapper.target = "_blank";
        wrapper.rel = "noopener noreferrer";
      }
      wrapper.appendChild(child);
      child = wrapper;
    }
    root.appendChild(child);
  }
}

function isSelectionInside(root, range) {
  return Boolean(root && range
    && root.contains(range.startContainer)
    && root.contains(range.endContainer));
}

function caretAtEnd(root) {
  const range = document.createRange();
  range.selectNodeContents(root);
  if (root.lastChild?.matches?.("br[data-note-end]")) range.setEndBefore(root.lastChild);
  range.collapse(false);
  return range;
}

// A final newline in a pre-wrapped editable has no line box for the caret
// in Chromium. A trailing placeholder keeps the next keystroke on that line.
function syncEndPlaceholder(root) {
  const needsBreak = root.textContent.endsWith("\n");
  const placeholder = root.querySelector("br[data-note-end]");
  if (placeholder && (!needsBreak || placeholder !== root.lastChild)) placeholder.remove();
  if (needsBreak && root.lastChild?.nodeName !== "BR") {
    const br = document.createElement("br");
    br.dataset.noteEnd = "";
    root.appendChild(br);
  }
}

function selectionOffsets(root, range) {
  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  return { start, end: start + range.toString().length };
}

// Map ordered offsets to ranges before changing any text. A single line
// can contain several text nodes separated by links and inline styles.
function textRanges(root, spans) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  let offset = 0;
  function locate(position) {
    while (node && offset + node.length < position) {
      offset += node.length;
      node = walker.nextNode();
    }
    return node ? [node, position - offset] : [root, root.childNodes.length];
  }
  return spans.map(({ offset, length }) => {
    const range = document.createRange();
    range.setStart(...locate(offset));
    range.setEnd(...locate(offset + length));
    return range;
  });
}

function applyListEdits(root, edits, start, end) {
  if (!root.textContent) root.replaceChildren();
  const ranges = textRanges(root, edits);
  for (let index = edits.length - 1; index >= 0; index--) {
    const range = ranges[index];
    range.deleteContents();
    if (edits[index].value) range.insertNode(document.createTextNode(edits[index].value));
  }
  root.normalize();
  const offset = offsetAfterEdits(start, edits);
  const length = offsetAfterEdits(end, edits) - offset;
  const [next] = textRanges(root, [{ offset, length }]);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(next);
}

const NoteRichTextEditor = forwardRef(function NoteRichTextEditor({
  id,
  className = "",
  placeholder = "",
  initialText = "",
  initialRichText = null,
  disabled = false,
  onChange,
  ...rest
}, ref) {
  const editorRef = useRef(null);
  const savedRangeRef = useRef(null);
  const savedFormattingRef = useRef({ bold: false, italic: false, underline: false, link: false });
  const initialContentRef = useRef({ initialText, initialRichText });

  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;
    const { initialText: startingText, initialRichText: startingRichText } = initialContentRef.current;
    const text = String(startingText || "");
    const segments = sanitizeNoteRichText(startingRichText);
    root.replaceChildren();
    if (segments.length && noteRichTextToPlainText(segments) === text) {
      appendFormattedText(root, segments);
    } else if (text) {
      root.appendChild(document.createTextNode(text));
    }
    syncEndPlaceholder(root);
  }, []);

  function captureSelection() {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return false;
    const range = selection.getRangeAt(0);
    if (!isSelectionInside(editorRef.current, range)) return false;
    savedRangeRef.current = range.cloneRange();
    return true;
  }

  function restoreSelection() {
    const root = editorRef.current;
    if (!root) return null;
    root.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return null;
    const range = isSelectionInside(root, savedRangeRef.current)
      ? savedRangeRef.current.cloneRange()
      : caretAtEnd(root);
    selection.removeAllRanges();
    selection.addRange(range);
    return range;
  }

  function getFormattingState() {
    const root = editorRef.current;
    const selection = window.getSelection();
    const liveRange = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const hasLiveRange = isSelectionInside(root, liveRange);
    const range = hasLiveRange ? liveRange : savedRangeRef.current;
    const state = { bold: false, italic: false, underline: false, link: false, bullets: false, numbers: false };
    if (!isSelectionInside(root, range)) return state;
    // The link URL field and keyboard toolbar focus must not replace the
    // editor's pending typing format with their own unformatted selection.
    if (!hasLiveRange || document.activeElement !== root) return { ...savedFormattingRef.current };
    const list = listAt(root.textContent, selectionOffsets(root, range).start);
    if (list) state[list] = true;
    let element = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer : range.startContainer.parentElement;
    while (element && element !== root) {
      state.bold ||= element.matches("b, strong") || /^(bold|[6-9]00)$/u.test(element.style.fontWeight);
      state.italic ||= element.matches("i, em") || element.style.fontStyle === "italic";
      state.underline ||= element.matches("u") || element.style.textDecoration.includes("underline");
      state.link ||= element.matches("a[href]");
      element = element.parentElement;
    }
    if (hasLiveRange && document.activeElement === root && document.queryCommandState) {
      for (const command of ["bold", "italic", "underline"]) {
        try {
          // This also captures a collapsed caret's pending typing format,
          // before any formatted text has been inserted into the editor.
          state[command] = document.queryCommandState(command);
        } catch {
          // Retain the selected text's markup when querying is unsupported.
        }
      }
    }
    savedFormattingRef.current = state;
    return state;
  }

  function emitChange() {
    syncEndPlaceholder(editorRef.current);
    const richText = readNoteRichTextFromElement(editorRef.current);
    onChange?.({ text: noteRichTextToPlainText(richText), richText });
    captureSelection();
  }

  function insertPlainText(value) {
    if (disabled) return;
    const range = restoreSelection();
    if (!range) return;
    range.deleteContents();
    const textNode = document.createTextNode(value);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    emitChange();
  }

  function format(command, href) {
    const root = editorRef.current;
    if (disabled || !root || !["bold", "italic", "underline", "link", "bullets", "numbers", "clear"].includes(command)) return false;
    const cleanHref = command === "link" ? sanitizeNoteLink(href) : "";
    if (command === "link" && !cleanHref) return false;
    const range = restoreSelection();
    if (!range) return false;

    if (command === "bullets" || command === "numbers") {
      const { start, end } = selectionOffsets(root, range);
      applyListEdits(root, listEdits(root.textContent, start, end, command), start, end);
      emitChange();
      return true;
    }
    if (command === "clear") {
      document.execCommand?.("unlink");
      document.execCommand?.("removeFormat");
      emitChange();
      return true;
    }

    if (command === "link" && range.collapsed) {
      const link = document.createElement("a");
      link.href = cleanHref;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = cleanHref;
      range.insertNode(link);
      range.setStartAfter(link);
      range.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      emitChange();
      return true;
    }

    const browserCommand = command === "link" ? "createLink" : command;
    let applied = false;
    try {
      applied = document.execCommand?.(browserCommand, false, cleanHref || undefined) || false;
    } catch {
      // The Range fallback below covers browsers that reject legacy editing commands.
    }
    if (!applied && !range.collapsed) {
      const wrapper = document.createElement({
        bold: "strong", italic: "em", underline: "u", link: "a",
      }[command]);
      if (command === "link") {
        wrapper.href = cleanHref;
        wrapper.target = "_blank";
        wrapper.rel = "noopener noreferrer";
      }
      wrapper.appendChild(range.extractContents());
      range.insertNode(wrapper);
      range.selectNodeContents(wrapper);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    } else if (!applied) {
      return false;
    }
    emitChange();
    return true;
  }

  useImperativeHandle(ref, () => ({
    format,
    captureSelection,
    getFormattingState,
    focus: restoreSelection,
  }));

  function insertLineBreak(softBreak) {
    captureSelection();
    const root = editorRef.current;
    const range = savedRangeRef.current;
    if (!softBreak && isSelectionInside(root, range)) {
      const { start, end } = selectionOffsets(root, range);
      const edits = listEnterEdits(root.textContent, start, end);
      if (edits) {
        applyListEdits(root, edits, start, start);
        emitChange();
        return;
      }
    }
    insertPlainText("\n");
  }

  function handleKeyDown(event) {
    if (disabled || event.nativeEvent.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const shortcut = { b: "bold", i: "italic", u: "underline" }[event.key.toLowerCase()];
      if (shortcut) {
        event.preventDefault();
        captureSelection();
        format(shortcut);
        return;
      }
    }
    if (event.key === "Enter") {
      event.preventDefault();
      insertLineBreak(event.shiftKey);
    }
  }

  // Mobile keyboards can dispatch beforeinput without a corresponding keydown.
  useEffect(() => {
    const root = editorRef.current;
    const onBreak = event => {
      if (disabled || !event.cancelable || !["insertParagraph", "insertLineBreak"].includes(event.inputType)) return;
      event.preventDefault();
      insertLineBreak(event.inputType === "insertLineBreak");
    };
    root.addEventListener("beforeinput", onBreak);
    return () => root.removeEventListener("beforeinput", onBreak);
  });

  function handlePaste(event) {
    event.preventDefault();
    captureSelection();
    insertPlainText(event.clipboardData.getData("text/plain").replace(/\r\n?/gu, "\n"));
  }

  function handleDrop(event) {
    event.preventDefault();
    if (disabled) return;
    const value = event.dataTransfer.getData("text/plain");
    if (value) insertPlainText(value);
  }

  return (
    <div
      {...rest}
      aria-multiline="true"
      className={`note-rich-text-editor ${className}`.trim()}
      contentEditable={!disabled}
      aria-disabled={disabled}
      data-placeholder={placeholder}
      id={id}
      onBlur={captureSelection}
      onClick={(event) => {
        if (event.target.closest?.("a")) event.preventDefault();
      }}
      onDrop={handleDrop}
      onInput={emitChange}
      onKeyDown={handleKeyDown}
      onKeyUp={captureSelection}
      onMouseUp={captureSelection}
      onPaste={handlePaste}
      ref={editorRef}
      role="textbox"
      suppressContentEditableWarning
    />
  );
});

export function NoteFormattedText({ text = "", richText }) {
  const fallback = String(text || "");
  const segments = trimNoteRichText(richText);
  if (!segments.length || noteRichTextToPlainText(segments) !== fallback.trim()) return fallback;

  return segments.map((segment, index) => {
    let child = segment.text;
    if (segment.underline) child = <u>{child}</u>;
    if (segment.italic) child = <em>{child}</em>;
    if (segment.bold) child = <strong>{child}</strong>;
    if (segment.href) {
      child = <a href={segment.href} rel="noopener noreferrer" target="_blank">{child}</a>;
    }
    return <span key={index}>{child}</span>;
  });
}

export default NoteRichTextEditor;

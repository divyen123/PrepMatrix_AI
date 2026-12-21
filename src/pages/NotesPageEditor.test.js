import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("./NotesPage.jsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("./NotesPage.css", import.meta.url), "utf8");
const toolbar = readFileSync(new URL("../components/NoteFormattingToolbar.jsx", import.meta.url), "utf8");
const tooltipStyles = readFileSync(new URL("../components/WarmTooltip.css", import.meta.url), "utf8");

test("Add Note keeps only its title and a compact formatting and save row", () => {
  const capture = page.slice(page.indexOf("{isCaptureOpen && createPortal("));
  assert.doesNotMatch(capture, /<span className="section-tag">Capture<\/span>/u);
  assert.doesNotMatch(capture, /Save doubts, questions, and revision reminders before they disappear/u);
  assert.match(capture, /<NoteRichTextEditor[\s\S]*?<NoteFormattingToolbar editorRef=\{noteCaptureDetailsRef\} \/>/u);
  assert.match(capture, /className="primary-btn notes-capture-save" type="submit">Save<\/button>/u);
  assert.match(styles, /\.notes-modal-card \.notes-form-row\s*\{\s*grid-template-columns: minmax\(0, 1fr\) 70px;/u);
  assert.match(tooltipStyles, /\.warm-tooltip\s*\{[\s\S]*?z-index: 13000;/u);
});

test("new and saved notes support lists, inline formatting, clearing styles and secure links", () => {
  assert.match(toolbar, /command: "bold"/u);
  assert.match(toolbar, /command: "italic"/u);
  assert.match(toolbar, /command: "underline"/u);
  assert.match(toolbar, /command: "bullets"/u);
  assert.match(toolbar, /command: "numbers"/u);
  assert.match(toolbar, /command: "clear"/u);
  assert.match(toolbar, /content="Add link"/u);
  assert.match(toolbar, /sanitizeNoteLink\(linkUrl\)/u);
  assert.match(page, /detailsRich: trimNoteRichText\(detailsRich\)/u);
  assert.match(page, /<NoteFormattingToolbar editorRef=\{noteEditDetailsRef\}/u);
  assert.match(page, /initialRichText=\{editNoteDetailsRich\}/u);
  assert.match(page, /const cleanRich = trimNoteRichText\(editNoteDetailsRich\)/u);
  assert.equal(page.match(/detailsRich: cleanRich/gu)?.length, 2);
  assert.match(page, /<NoteFormattedText[\s\S]*?richText=\{selectedNote\.detailsRich\}/u);
});

test("fullscreen reuses the open editor in both dialogs and can be exited with Escape", () => {
  assert.equal(page.match(/\{fullscreenControl\}/gu)?.length, 2);
  assert.equal(page.match(/if \(event.key === "Escape"\) \{\s*event.preventDefault\(\);\s*if \(savingDraftRef.current \|\| exitFullscreen\(\)\) return;/gu)?.length, 2);
});

test("the edit button cannot be reused as the save submitter during the same click", () => {
  const footer = page.slice(page.indexOf('className={`note-details-footer'));
  assert.match(footer, /<div key="editing" className="note-dialog-edit-actions">/u);
  assert.match(footer, /form="note-details-edit-form"\s+type="submit"/u);
  assert.match(footer, /aria-label="Edit note"[^>]*?className="note-dialog-button is-edit"/u);
});

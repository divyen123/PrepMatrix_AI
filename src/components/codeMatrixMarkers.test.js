import test from "node:test";
import assert from "node:assert/strict";
import { EditorState } from "@codemirror/state";
import { EditorView, lineNumberMarkers } from "@codemirror/view";
import { breakpointLine, replayHighlight } from "./codeMatrixMarkers.js";

test("replacing a replay with a shorter program cannot leave markers beyond the new document", () => {
  const doc = "values = [10, 20, 30]\nvalues.pop()\nprint(values)";
  let state = EditorState.create({ doc, extensions: [breakpointLine(2), replayHighlight(3)] });
  const position = facet => {
    const set = state.facet(facet)[0];
    return set.size ? set.iter().from : null;
  };
  assert.equal(position(lineNumberMarkers), doc.indexOf("values.pop"));
  assert.equal(position(EditorView.decorations), doc.indexOf("print"));
  state = state.update({ changes: { from: 0, to: doc.length, insert: "print(7)" } }).state;
  assert.equal(position(lineNumberMarkers), null);
  assert.equal(position(EditorView.decorations), null);
  state = state.update({ changes: { from: 0, insert: "a = 2\nb = 5\n" } }).state;
  assert.equal(position(lineNumberMarkers), 6);
  assert.equal(position(EditorView.decorations), 12);
});

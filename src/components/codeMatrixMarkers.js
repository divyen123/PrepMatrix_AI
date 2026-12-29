import { RangeSet } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, lineNumberMarkers } from "@codemirror/view";

class Breakpoint extends GutterMarker {
  elementClass = "lab-breakpoint";
}
const pauseMarker = new Breakpoint();
const replayMarker = Decoration.line({ class: "lab-command-line" });

// Edits reach CodeMirror before React clears a replay or breakpoint. Resolve
// the line on the new document during the edit itself so an old offset can't
// outlive the text it marked.
function markLine(facet, marker, number) {
  if (!Number.isInteger(number) || number < 1) return [];
  return facet.compute(["doc"], ({ doc }) =>
    number <= doc.lines ? RangeSet.of(marker.range(doc.line(number).from)) : RangeSet.empty);
}

export const breakpointLine = number => markLine(lineNumberMarkers, pauseMarker, number);
export const replayHighlight = number => markLine(EditorView.decorations, replayMarker, number);

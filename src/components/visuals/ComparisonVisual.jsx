import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function ComparisonVisual({ visual }) {
  const { columns, rows } = visual;
  // While testing, holds the cells the student has already turned over.
  const [shown, setShown] = useState(null);
  const total = columns.length * rows.length;
  const isHidden = (key) => shown !== null && !shown.includes(key);
  return (
    <>
      <div aria-label={visual.title} className="study-compare" role="table" style={{ "--columns": columns.length }}>
        <div className="is-head" role="row">
          <span aria-label="Compared on" role="columnheader" />
          {columns.map((column) => <strong key={column} role="columnheader">{column}</strong>)}
        </div>
        {rows.map((row, rowIndex) => (
          <div key={rowIndex} role="row">
            <span role="rowheader">{row.aspect}</span>
            {row.cells.map((cell, columnIndex) => {
              const key = `${rowIndex}:${columnIndex}`;
              return (
                <div className={isHidden(key) ? "is-hidden" : ""} key={key} role="cell">
                  {isHidden(key) ? (
                    <button
                      aria-label={`Show ${row.aspect} for ${columns[columnIndex]}`}
                      onClick={() => setShown([...shown, key])}
                      type="button"
                    >Tap to check</button>
                  ) : cell}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="study-visual-controls">
        <button className="is-main" onClick={() => setShown(shown ? null : [])} type="button">
          {shown ? <Eye aria-hidden="true" size={14} /> : <EyeOff aria-hidden="true" size={14} />}
          {shown ? "Show all" : "Test yourself"}
        </button>
        <span aria-live="polite">{shown ? `${shown.length} of ${total} checked` : "Hide the answers and recall them"}</span>
      </div>
    </>
  );
}

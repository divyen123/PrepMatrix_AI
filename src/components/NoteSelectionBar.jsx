import { useState } from "react";
import { Archive, ArchiveRestore, CheckCheck, FolderInput, Trash2, X } from "lucide-react";

export default function NoteSelectionBar({
  notes, folders, archived, canResolve, onAll, onClear, onResolve, onArchive, onMove, onNewFolder, onDelete,
}) {
  const [confirming, setConfirming] = useState(false);
  const ArchiveIcon = archived ? ArchiveRestore : Archive;
  const shared = notes.some(note => note.collaboration?.role === "owner");

  return (
    <div className="note-selection-bar" role="group" aria-label="Selected note actions">
      {confirming ? (
        <>
          <strong>Delete {notes.length} {notes.length === 1 ? "note" : "notes"}{shared ? " and stop sharing" : ""}?</strong>
          <button type="button" autoFocus onClick={() => setConfirming(false)}>Cancel</button>
          <button type="button" className="is-danger" onClick={onDelete}><Trash2 size={15} />Confirm delete</button>
        </>
      ) : (
        <>
          <strong aria-live="polite">{notes.length} selected</strong>
          <button type="button" onClick={onAll}>Select all</button>
          <button type="button" disabled={!canResolve} onClick={onResolve}><CheckCheck size={16} />Resolve</button>
          {!archived && (
            <label className="note-selection-move">
              <FolderInput size={15} />Move to
              <select aria-label="Move selected notes to" value="" onChange={event =>
                event.target.value === "new" ? onNewFolder() : onMove(event.target.value)}>
                <option value="" disabled>Move to…</option>
                <option value="new">+ New folder…</option>
                {folders.length > 0 && <option value="unfiled">Unfiled</option>}
                {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
              </select>
            </label>
          )}
          <button type="button" onClick={onArchive}><ArchiveIcon size={15} />{archived ? "Unarchive" : "Archive"}</button>
          <button type="button" onClick={() => setConfirming(true)} className="is-danger"><Trash2 size={15} />Delete</button>
          <button type="button" aria-label="Clear selection" title="Clear selection (Esc)" onClick={onClear}><X size={16} /></button>
        </>
      )}
    </div>
  );
}

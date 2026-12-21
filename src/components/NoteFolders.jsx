import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, Files, FolderOpen, Inbox, Pencil, Trash2, X } from "lucide-react";
import api from "../utils/apiClient";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import FolderFloat from "./FolderFloat";
import "./NoteFolders.css";

const colors = [
  ["#23565b", "#347479"],
  ["#383965", "#54568b"],
  ["#64455f", "#875877"],
  ["#665032", "#896843"],
];

function FolderDialog({ action, folder, profileId, onClose, onSaved, noteIds, queueBoardWrite }) {
  const ref = useRef(null);
  const [name, setName] = useState(folder?.name || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const removing = action === "Remove";
  const submitLabel = noteIds ? "Create and move" : action === "Rename" ? "Save" : action + " folder";
  useEffect(() => {
    const dialog = ref.current;
    const unlock = acquireDocumentScrollLock();
    dialog.showModal();
    dialog.querySelector("input")?.select();
    return () => {
      dialog.close();
      unlock();
    };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy || (!removing && !name.trim())) return;
    setBusy(true);
    const path = "/api/notes/folders";
    const options = { academicProfileId: profileId };
    try {
      const { folders } = await queueBoardWrite(() => {
        if (removing) return api.delete(path + "/" + folder.id, options);
        if (folder) return api.patch(path + "/" + folder.id, { name }, options);
        return api.post(path, { name, noteIds }, options);
      });
      onSaved(folders, removing ? folder.id : null, noteIds);
      onClose();
    } catch (err) {
      setError(err.message || "Could not save your changes.");
      setBusy(false);
    }
  }

  return createPortal(
    <dialog ref={ref} className="note-details-dialog notes-modal-card note-folder-dialog"
      aria-labelledby="folder-dialog-title" onCancel={event => {
        event.preventDefault();
        if (!busy) onClose();
      }}>
      <form onSubmit={submit}>
        <div className="notes-dialog-header">
          <h3 id="folder-dialog-title">{noteIds ? "New folder" : action + " folder"}</h3>
          <button type="button" aria-label="Close" className="note-details-close" disabled={busy} onClick={onClose}><X size={16} /></button>
        </div>
        {noteIds && <p>Move {noteIds.length} selected {noteIds.length === 1 ? "note" : "notes"} into this folder.</p>}
        {removing ? (
          <p>Remove “{folder.name}”? Its notes will become unfiled. Archived notes will stay in the archive.</p>
        ) : (
          <label className="field-stack">
            Folder name
            <input required maxLength={80} placeholder="Data structures" value={name} disabled={busy}
              onChange={event => { setName(event.target.value); setError(""); }} />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="folder-dialog-actions">
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={removing ? "is-danger" : "primary-btn"}
            disabled={busy || (!removing && !name.trim())}>{busy ? "Saving…" : submitLabel}</button>
        </div>
      </form>
    </dialog>, document.body,
  );
}

export default function NoteFolders({
  folders, notes, view, onView, onOpen, onSaved, profileId, destination, action, setAction, queueBoardWrite,
}) {
  const current = folders.find(folder => folder.id === view);
  const archived = view === "archive";
  const row = useRef(null);
  const previousCount = useRef(folders.length);
  useEffect(() => {
    if (folders.length > previousCount.current && row.current) {
      row.current.scrollLeft = row.current.scrollWidth;
    }
    previousCount.current = folders.length;
  }, [folders.length]);
  const contents = new Map(folders.map(folder => [folder.id, []]));
  let archiveCount = 0;
  for (const note of notes) {
    if (note.archivedAt) archiveCount++;
    else contents.get(note.folderId)?.push(note);
  }

  return (
    <div className="note-folders">
      <div className="note-view-bar">
        <nav aria-label="Note views">
          <button type="button" aria-pressed={view === "all"} onClick={() => onView("all")}>
            <Files size={15} />All notes
          </button>
          {folders.length > 0 && (
            <button type="button" aria-pressed={view === "unfiled"} onClick={() => onView("unfiled")}
              data-note-destination="" className={destination === "" ? "is-drop" : ""}>
              <Inbox size={15} />Unfiled
            </button>
          )}
          <button type="button" aria-pressed={archived} onClick={() => onView("archive")}>
            <Archive size={15} />Archived{archiveCount > 0 && <span>{archiveCount}</span>}
          </button>
        </nav>
      </div>
      {!archived && folders.length > 0 && (
        <div className="note-folder-grid" ref={row} role="group" aria-label="Note folders">
          {folders.map((folder, index) => {
            const items = contents.get(folder.id);
            const [back, front] = colors[index % colors.length];
            const active = view === folder.id;
            const drop = destination === folder.id;
            return (
              <div key={folder.id} data-note-destination={folder.id}
                className={`note-folder-tile${active ? " is-active" : ""}${drop ? " is-drop" : ""}`}>
                <FolderFloat label={folder.name} active={active} onActivate={() => onView(active ? "all" : folder.id)}
                  items={items.slice(0, 2).map(note => ({ value: note.id, label: note.topic || "Untitled note" }))}
                  sublabel={drop ? "Drop to move here" : items.length + (items.length === 1 ? " note" : " notes")}
                  onSelect={onOpen} folderColor={back} frontColor={front}
                  width={166} height={92} radius={11} spread={100} lift={43} tilt={5} drift={0.24} />
              </div>
            );
          })}
        </div>
      )}
      {current && (
        <div className="note-folder-current">
          <FolderOpen size={16} /><strong>{current.name}</strong>
          <button type="button" aria-label="Rename folder" title="Rename folder" onClick={() => setAction({ type: "Rename" })}><Pencil size={14} /></button>
          <button type="button" aria-label="Remove folder" title="Remove folder" onClick={() => setAction({ type: "Remove" })}><Trash2 size={14} /></button>
        </div>
      )}
      {action && <FolderDialog action={action.type} folder={action.type === "Create" ? null : current}
        noteIds={action.noteIds} queueBoardWrite={queueBoardWrite}
        profileId={profileId} onClose={() => setAction(null)} onSaved={onSaved} />}
    </div>
  );
}

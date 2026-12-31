import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Folder, Inbox, LoaderCircle, NotebookPen } from "lucide-react";
import api from "../utils/apiClient";
import { CODE_MATRIX_LANGUAGES } from "../utils/codeMatrixWorkspace.js";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import { toast } from "../utils/toast";

export default function CodeMatrixSaveNote({ academicProfileId, language, code, webFiles }) {
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [folders, setFolders] = useState(null);
  const [folderLoadFailed, setFolderLoadFailed] = useState(false);
  const [folderAttempt, setFolderAttempt] = useState(0);
  const [folderId, setFolderId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2200);
    return () => clearTimeout(timer);
  }, [saved]);

  function openPicker() {
    setSaved(false);
    setFolderId("");
    setFolders(null);
    setFolderLoadFailed(false);
    setError("");
    setDraft({ requestId: crypto.randomUUID(), language, code, webFiles });
  }

  useLayoutEffect(() => {
    if (!draft) return;
    const dialog = dialogRef.current;
    const trigger = triggerRef.current;
    const unlock = acquireDocumentScrollLock();
    dialog.showModal();
    return () => {
      dialog.close();
      unlock();
      // The dialog may be removed before the browser restores focus.
      window.requestAnimationFrame(() => {
        if (!dialog.open && trigger?.isConnected) trigger.focus();
      });
    };
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
    let active = true;
    api.get("/api/notes/folders", { academicProfileId }).then(({ folders }) => {
      if (active) setFolders(folders || []);
    }).catch(() => {
      if (!active) return;
      setFolders([]);
      setFolderLoadFailed(true);
    });
    return () => { active = false; };
  }, [academicProfileId, draft, folderAttempt]);

  function retryFolders() {
    setFolders(null);
    setFolderLoadFailed(false);
    setFolderAttempt(attempt => attempt + 1);
  }

  async function save(event) {
    event.preventDefault();
    if (saving || !draft || !folders) return;
    setSaving(true);
    setError("");
    try {
      const { noteId } = await api.post("/api/notes/code-matrix", {
        ...draft, ...(folderId && { folderId }),
      }, { academicProfileId });
      if (!noteId) throw new Error("Could not confirm the save. Try again.");
      setDraft(null);
      // The app's toast sits behind the native dialog used by Interactive Labs.
      if (triggerRef.current?.closest("dialog[open]")) {
        setSaved(true);
        return;
      }
      const destination = folders.find(folder => folder.id === folderId);
      toast.success(destination ? `Code saved to ${destination.name}` : "Code saved to Notes", {
        actionLabel: "Open",
        onAction: () => navigate(`/notes?note=${encodeURIComponent(noteId)}`),
      });
    } catch (error) {
      if (folderId && error.status === 404) {
        setFolders(current => current.filter(folder => folder.id !== folderId));
        setFolderId("");
      }
      setError(!error.status || error.status >= 500 || error.message === "Request failed."
        ? "Couldn’t reach Notes. Check your connection and try saving again."
        : error.message || "Could not save code to Notes. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const close = () => { if (!saving) setDraft(null); };
  return (
    <>
      <button ref={triggerRef} type="button" className="cmx-save-note" aria-label="Save to Notes" aria-haspopup="dialog"
        title={webFiles ? "Save all three web files to Notes" : "Save to Notes"}
        disabled={!code.trim()} onClick={openPicker}>
        {saved ? <Check size={15} /> : <NotebookPen size={15} />}
        <span aria-live="polite">{saved ? "Saved to Notes" : "Save to Notes"}</span>
      </button>
      {draft && (
        <dialog ref={dialogRef} className="cmx-save-dialog" aria-labelledby="cmx-save-title"
          onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
          onClick={event => { if (event.target === event.currentTarget) close(); }}>
          <form onSubmit={save}>
            <header>
              <h2 id="cmx-save-title">Save to Notes</h2>
              <span>{draft.webFiles ? "3 web files" : CODE_MATRIX_LANGUAGES.find(item => item.id === draft.language)?.file}</span>
            </header>
            <div className="cmx-save-folders" role="radiogroup" aria-label="Folder">
              {[{ id: "", name: "Unfiled" }, ...(folders || [])].map(folder => {
                const Icon = folder.id ? Folder : Inbox;
                return (
                  <label key={folder.id} title={folder.name}>
                    <input type="radio" name="folderId" value={folder.id} checked={folder.id === folderId}
                      disabled={saving} onChange={() => { setFolderId(folder.id); setError(""); }} />
                    <Icon size={16} aria-hidden="true" />
                    <span>{folder.name}</span>
                    {folder.id === folderId && <Check size={15} aria-hidden="true" />}
                  </label>
                );
              })}
              {!folders && <p role="status">Loading folders…</p>}
            </div>
            {folderLoadFailed && <div className="cmx-save-folder-error" role="alert">
              <p>Couldn’t load folders. You can still save unfiled.</p>
              <button type="button" className="cmx-button" onClick={retryFolders} disabled={saving}>Retry folders</button>
            </div>}
            {error && <p role="alert">{error}</p>}
            <footer>
              <button type="button" className="cmx-button" disabled={saving} onClick={close}>Cancel</button>
              <button type="submit" className="cmx-button cmx-primary" disabled={!folders || saving}>
                {saving && <LoaderCircle className="cmx-spin" size={14} />}
                {saving ? "Saving…" : "Save"}
              </button>
            </footer>
          </form>
        </dialog>
      )}
    </>
  );
}

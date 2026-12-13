import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clock3,
  Copy,
  Ellipsis,
  PenLine,
  Share2,
  FileText,
  History,
  LayoutTemplate,
  LoaderCircle,
  RefreshCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  filterResumeHistory,
  reconcileResumeHistorySearch,
} from "../utils/resumeHistory";
import "./ResumeHistorySection.css";

function formatHistoryDate(value, now) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Edited recently";
  const minutes = Math.floor((now - date.getTime()) / 60000);
  if (minutes < 1) return "Edited just now";
  if (minutes < 60) return `Edited ${minutes} min ago`;
  if (minutes < 1440) return `Edited ${Math.floor(minutes / 60)} hr ago`;
  return "Edited " + date.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
}

function HistoryDialog({ action, onClose, onSubmit, busy }) {
  const ref = useRef(null);
  const { entry, versions } = action;
  const [title, setTitle] = useState(entry.name);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState("");
  const version = versions?.[selected];

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector("input")?.select();
    return () => dialog.close();
  }, []);

  return (
    <dialog className="resume-history-dialog" ref={ref} aria-labelledby="resume-history-action-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (!await onSubmit(versions ? version : title.trim())) setError("Could not save this change. Please try again.");
      }}>
        <h3 id="resume-history-action-title">{versions ? "Version history" : "Rename resume"}</h3>
        {versions ? (
          <>
            <strong>{entry.name}</strong>
            {version ? (
              <>
                <label>Previous saves
                  <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
                    {versions.map((item, index) => (
                      <option key={item.revision} value={index}>
                        {new Date(item.updatedAt).toLocaleString()} · v{item.revision}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="resume-version-summary">
                  <strong>{version.draft.personal.fullName || "Untitled"} · {templateLabel(version.layout.template)}</strong>
                  <span>{version.draft.personal.headline}</span>
                  <p>{version.draft.summary || "No summary"}</p>
                  <span>{version.draft.skills.join(", ")}</span>
                </div>
                <small>Restoring replaces the content and layout. The current draft stays in version history.</small>
              </>
            ) : <p>Earlier versions will appear here after your next edit.</p>}
          </>
        ) : (
          <label>Resume name
            <input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>{versions && !version ? "Close" : "Cancel"}</button>
          {(!versions || version) && <button type="submit" disabled={busy || (!versions && !title.trim())}>
            {versions ? "Restore version" : "Save name"}
          </button>}
        </footer>
      </form>
    </dialog>
  );
}

function templateLabel(value) {
  const label = String(value || "balanced").replace(/[-_]+/g, " ").trim();
  return label ? label.replace(/\b\w/g, (letter) => letter.toUpperCase()) : "Balanced";
}

export default function ResumeHistorySection({
  entries = [],
  loading = false,
  error = "",
  selectedId = "",
  onSelect,
  onRename,
  onDuplicate,
  onShare,
  onVersions,
  onRestore,
  disabled = false,
  onDelete,
  onDeleteAll,
  onRetry,
}) {
  const [search, setSearch] = useState("");
  const [menuId, setMenuId] = useState("");
  const [action, setAction] = useState(null);
  const [now, setNow] = useState(Date.now);
  const menuButton = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!menuId) return undefined;
    const dismiss = (event) => {
      if (!event.target.closest?.(".resume-history-card__menu") && !menuButton.current?.contains(event.target)) setMenuId("");
    };
    const escape = (event) => {
      if (event.key === "Escape") {
        setMenuId("");
        menuButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuId]);
  const [pendingDeleteId, setPendingDeleteId] = useState("");
  const [deleteAllConfirmOpen, setDeleteAllConfirmOpen] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const actionLockRef = useRef(false);
  const normalizedEntries = useMemo(() => filterResumeHistory(entries), [entries]);
  const filteredEntries = useMemo(
    () => filterResumeHistory(normalizedEntries, search),
    [normalizedEntries, search],
  );
  const hasHistory = normalizedEntries.length > 0;
  const isEmpty = !loading && !error && !hasHistory;
  const query = search.trim();
  const interactionLocked = disabled || loading || Boolean(busyAction);

  useEffect(() => {
    if (!hasHistory) {
      setSearch((currentSearch) => reconcileResumeHistorySearch(currentSearch, hasHistory));
    }
  }, [hasHistory]);

  const runAction = async (key, callback) => {
    if (actionLockRef.current) return false;
    actionLockRef.current = true;
    setBusyAction(key);
    try {
      await callback?.();
      return true;
    } catch {
      return false;
    } finally {
      actionLockRef.current = false;
      setBusyAction("");
    }
  };

  const selectEntry = async (entry) => {
    await runAction(`select:${entry.id}`, () => onSelect?.(entry));
  };

  const deleteEntry = async (entry) => {
    const deleted = await runAction(`delete:${entry.id}`, () => onDelete?.(entry.id, entry));
    if (deleted) setPendingDeleteId("");
  };

  const deleteAll = async () => {
    const deleted = await runAction("delete-all", () => onDeleteAll?.());
    if (deleted) {
      setDeleteAllConfirmOpen(false);
      setPendingDeleteId("");
    }
  };

  return (
    <section
      className={"resume-history-section" + (isEmpty ? " is-empty" : "")}
      aria-labelledby="resume-history-title"
      id="resume-history"
    >
      <header className="resume-history-header">
        <div className="resume-history-heading">
          <span className="resume-history-heading__icon" aria-hidden="true">
            <History size={19} />
          </span>
          <div>
            <div className="resume-history-title-row">
              <h2 id="resume-history-title">Resume history</h2>
              <span className="resume-history-count" aria-label={`${normalizedEntries.length} saved resumes`}>
                {normalizedEntries.length}
              </span>
            </div>
            {isEmpty && (
              <p className="resume-history-empty-message" role="status">
                No saved resumes yet
              </p>
            )}
          </div>
        </div>

        <div className="resume-history-header-actions">
          {hasHistory && (
            <label className="resume-history-search">
              <Search aria-hidden="true" size={15} />
              <span className="resume-history-sr-only">Search resume history</span>
              <input
                aria-controls="resume-history-list"
                disabled={loading}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search resumes"
                type="search"
                value={search}
              />
              {search && (
                <button
                  aria-label="Clear resume history search"
                  className="resume-history-search__clear"
                  disabled={interactionLocked}
                  onClick={() => setSearch("")}
                  type="button"
                >
                  <X aria-hidden="true" size={14} strokeWidth={2.8} />
                </button>
              )}
            </label>
          )}

          {deleteAllConfirmOpen ? (
            <div
              aria-label="Confirm deleting all resume history"
              className="resume-history-confirm resume-history-confirm--global"
              role="group"
            >
              <button
                aria-label="Confirm delete all resume history"
                className="is-confirm"
                disabled={interactionLocked && busyAction !== "delete-all"}
                onClick={deleteAll}
                title="Confirm delete all"
                type="button"
              >
                {busyAction === "delete-all"
                  ? <LoaderCircle aria-hidden="true" className="is-spinning" size={16} />
                  : <Check aria-hidden="true" size={17} strokeWidth={3} />}
              </button>
              <button
                aria-label="Cancel deleting all resume history"
                className="is-cancel"
                disabled={interactionLocked}
                onClick={() => setDeleteAllConfirmOpen(false)}
                title="Cancel delete all"
                type="button"
              >
                <X aria-hidden="true" size={17} strokeWidth={3} />
              </button>
            </div>
          ) : (
            <button
              aria-label="Delete all resume history"
              className="resume-history-delete-all"
              disabled={interactionLocked || normalizedEntries.length === 0}
              onClick={() => {
                setPendingDeleteId("");
                setDeleteAllConfirmOpen(true);
              }}
              title="Delete all resume history"
              type="button"
            >
              <Trash2 aria-hidden="true" size={17} />
            </button>
          )}
        </div>
      </header>

      <p className="resume-history-sr-only" aria-live="polite">
        {query
          ? `${filteredEntries.length} of ${normalizedEntries.length} resumes match ${query}.`
          : `${normalizedEntries.length} resumes in history.`}
      </p>

      {loading && normalizedEntries.length === 0 ? (
        <div className="resume-history-state" role="status" aria-live="polite">
          <LoaderCircle aria-hidden="true" className="is-spinning" size={24} />
          <strong>Loading resume history</strong>
          <span>Your saved resume versions are being prepared.</span>
        </div>
      ) : error ? (
        <div className="resume-history-state resume-history-state--error" role="alert">
          <RefreshCcw aria-hidden="true" size={23} />
          <strong>Resume history is unavailable</strong>
          <span>{error}</span>
          {onRetry && (
            <button disabled={interactionLocked} onClick={onRetry} type="button">
              <RefreshCcw aria-hidden="true" size={15} /> Retry
            </button>
          )}
        </div>
      ) : normalizedEntries.length === 0 ? null : filteredEntries.length === 0 ? (
        <div className="resume-history-state resume-history-state--empty">
          <Search aria-hidden="true" size={24} />
          <strong>No matching resumes</strong>
          <span>No resume names match &ldquo;{query}&rdquo;.</span>
          <button disabled={interactionLocked} onClick={() => setSearch("")} type="button">
            Clear search
          </button>
        </div>
      ) : (
        <div
          aria-busy={interactionLocked}
          className="resume-history-list"
          id="resume-history-list"
        >
          {filteredEntries.map((entry) => {
            const isSelected = selectedId === entry.id;
            const isSelecting = busyAction === `select:${entry.id}`;
            const isDeleting = busyAction === `delete:${entry.id}`;
            const headline = entry.headline || entry.draft?.personal?.headline || "Editable resume version";
            return (
              <article
                className={`resume-history-card${isSelected ? " is-selected" : ""}`}
                key={entry.id}
              >
                <button
                  aria-label={`Load ${entry.name} from resume history`}
                  aria-pressed={isSelected}
                  className="resume-history-card__load"
                  disabled={interactionLocked}
                  onClick={() => selectEntry(entry)}
                  type="button"
                >
                  <span className="resume-history-card__paper" aria-hidden="true">
                    {isSelecting ? <LoaderCircle className="is-spinning" size={25} /> : <FileText size={25} />}
                    <i /><i /><i />
                  </span>
                  <strong title={entry.name}>{entry.name}</strong>
                  <span className="resume-history-card__headline" title={headline}>{headline}</span>
                  <span className="resume-history-card__meta">
                    <span><Clock3 aria-hidden="true" size={12} /> {formatHistoryDate(entry.updatedAt || entry.generatedAt, now)}</span>
                    <span><LayoutTemplate aria-hidden="true" size={12} /> {templateLabel(entry.layout?.template)}</span>
                  </span>
                  {isSelected && <span className="resume-history-card__selected"><Check size={12} strokeWidth={3} /> Loaded</span>}
                </button>

                <div className="resume-history-card__actions">
                  {pendingDeleteId === entry.id ? (
                    <div
                      aria-label={`Confirm deleting ${entry.name}`}
                      className="resume-history-confirm"
                      role="group"
                    >
                      <button
                        aria-label={`Confirm delete ${entry.name}`}
                        className="is-confirm"
                        disabled={interactionLocked && !isDeleting}
                        onClick={(event) => {
                          event.stopPropagation();
                          deleteEntry(entry);
                        }}
                        title="Confirm delete"
                        type="button"
                      >
                        {isDeleting
                          ? <LoaderCircle aria-hidden="true" className="is-spinning" size={14} />
                          : <Check aria-hidden="true" size={15} strokeWidth={3} />}
                      </button>
                      <button
                        aria-label={`Cancel deleting ${entry.name}`}
                        className="is-cancel"
                        disabled={interactionLocked}
                        onClick={(event) => {
                          event.stopPropagation();
                          setPendingDeleteId("");
                        }}
                        title="Cancel delete"
                        type="button"
                      >
                        <X aria-hidden="true" size={15} strokeWidth={3} />
                      </button>
                    </div>
                  ) : (
                    <button
                      aria-label={`More actions for ${entry.name}`}
                      aria-expanded={menuId === entry.id}
                      className="resume-history-card__more"
                      disabled={interactionLocked}
                      onClick={(event) => {
                        menuButton.current = event.currentTarget;
                        setMenuId(menuId === entry.id ? "" : entry.id);
                        setPendingDeleteId("");
                        setDeleteAllConfirmOpen(false);
                      }}
                      title="Resume actions"
                      type="button"
                    >
                      <Ellipsis aria-hidden="true" size={18} />
                    </button>
                  )}
                </div>
                <div className="resume-history-card__menu" hidden={menuId !== entry.id}
                  role="group" aria-label={`Actions for ${entry.name}`} onClick={() => setMenuId("")}>
                  <button type="button" onClick={() => setAction({ entry })}><PenLine size={14} /> Rename</button>
                  <button type="button" onClick={() => runAction("duplicate", () => onDuplicate(entry))}>
                    <Copy size={14} /> Duplicate
                  </button>
                  <button type="button" onClick={() => runAction("share", () => onShare(entry))}>
                    <Share2 size={14} /> Share
                  </button>
                  <button type="button" onClick={() => runAction("versions", async () => {
                    const result = await onVersions(entry);
                    setAction({ entry, ...result });
                  })}>
                    <History size={14} /> Version history
                  </button>
                  <button type="button" aria-label={`Delete ${entry.name} from resume history`}
                    onClick={() => setPendingDeleteId(entry.id)}>
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {action && (
        <HistoryDialog action={action} busy={interactionLocked} onClose={() => setAction(null)}
          onSubmit={async (value) => {
            const ok = await runAction("edit", () => action.versions
              ? onRestore(action.entry, value, action.revision)
              : onRename(action.entry, value));
            if (ok) setAction(null);
            return ok;
          }}
        />
      )}
    </section>
  );
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import api from "../utils/apiClient.js";
import { createFreshResumeBuilderState, createResumeItemId } from "../utils/resumeBuilder.js";
import { createResumeAutosave, createResumeUndo, newResumeId, sameResumeContent, savedStatus } from "../utils/resumeAutosave.js";
import { loadResumeHistoryEntry, normalizeResumeHistory } from "../utils/resumeHistory.js";

function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

export default function useResumeDocuments({ profile, academic, builder, onChange, shared, announce }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState(savedStatus);
  const [changing, setChanging] = useState(false);
  const sequence = useRef(0);
  const switching = useRef(false);
  const initialized = useRef(false);
  const current = useRef(builder);
  const change = useRef(onChange);
  const [undo] = useState(createResumeUndo);
  const options = useMemo(() => ({ academicProfileId: profile }), [profile]);
  const remember = useCallback((resume) => {
    setEntries((rows) => normalizeResumeHistory([resume, ...rows]));
  }, []);
  // ResumeWorkspace keys each editor by academic profile or shared document.
  const [save] = useState(() => createResumeAutosave({
    api, profile, storage: browserStorage(), onSaved: remember, onStatus: setStatus,
  }));

  useLayoutEffect(() => {
    current.current = builder;
    change.current = onChange;
  }, [builder, onChange]);

  const publish = useCallback((next) => {
    current.current = next;
    change.current?.(next);
  }, []);

  const show = useCallback((entry) => {
    undo.resetGroup();
    save.select(entry.revision ?? 0);
    publish(loadResumeHistoryEntry(entry, current.current));
  }, [publish, save, undo]);

  const loadResumeHistory = useCallback(async () => {
    if (shared) return;
    const seq = ++sequence.current;
    const recovering = !initialized.current && save.read();
    const id = recovering?.id || current.current.historyId;
    setLoading(true);
    setError("");
    try {
      const payload = await api.getResumeHistory(options);
      if (seq !== sequence.current) return;
      const rows = normalizeResumeHistory(payload.history);
      setEntries(rows);
      if (initialized.current) return;
      const active = rows.find((entry) => entry.id === id);
      let remote = active && (await api.getResumeHistoryItem(id, options)).resume;
      if (!id && current.current.updatedAt) {
        // Older workspaces did not store a card ID. Link only an unambiguous
        // exact match, never a guess based on the student's name alone.
        const candidates = rows.filter((row) => row.name === current.current.draft.personal.fullName
          && row.headline === current.current.draft.personal.headline
          && row.layout.template === current.current.layout.template);
        if (candidates.length === 1) {
          const { resume } = await api.getResumeHistoryItem(candidates[0].id, options);
          if (sameResumeContent(resume, current.current)) remote = resume;
        }
      }
      if (seq !== sequence.current) return;
      if (!recovering && remote) show(remote);
      if (recovering) {
        publish(loadResumeHistoryEntry(recovering, current.current));
        save.recover(recovering, remote);
      } else if (id && !remote) {
        // The active document was removed elsewhere. Never revive its deleted ID.
        publish({ ...current.current, historyId: "", updatedAt: new Date().toISOString() });
      }
    } catch (err) {
      if (seq !== sequence.current) return;
      if (recovering) {
        publish(loadResumeHistoryEntry(recovering, current.current));
        save.recover(recovering);
      } else if (!initialized.current && id) {
        const { draft, layout } = current.current;
        save.select(null, { draft, layout });
      }
      setError(err.message || "Resume history could not be loaded.");
    } finally {
      if (seq === sequence.current) {
        initialized.current = true;
        setLoading(false);
      }
    }
  }, [options, publish, save, shared, show]);

  useEffect(() => {
    if (shared) return undefined;
    const reconnect = () => {
      save.retry();
      if (error) void loadResumeHistory();
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [error, loadResumeHistory, save, shared]);

  useEffect(() => {
    if (shared) return undefined;
    const leave = () => {
      if (document.visibilityState === "hidden") save.retry();
    };
    const warn = (event) => {
      if (save.pending && !save.backedUp) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", leave);
    return () => {
      sequence.current = sequence.current + 1;
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", leave);
      save.retry();
    };
  }, [save, shared]);

  function write(next, extra) {
    const updated = { ...next, updatedAt: new Date().toISOString() };
    if (!updated.historyId) {
      save.select(-1);
      updated.historyId = newResumeId();
    }
    publish(updated);
    save.queue(updated, extra);
  }

  function edit(producer, group) {
    if (switching.current) return;
    const before = current.current;
    const next = producer(before);
    if (next.draft === before.draft && next.layout === before.layout) return;
    write(next);
    undo.record(current.current.historyId, before, group);
  }

  function move(redo) {
    if (switching.current) return;
    const active = current.current;
    const content = undo.move(active.historyId, active, redo);
    if (content) write({ ...active, ...content });
  }

  async function run(action, flush = true) {
    if (switching.current) throw new Error("A resume change is already in progress.");
    switching.current = true;
    setChanging(true);
    const seq = sequence.current;
    try {
      if (flush) await save.flush();
      if (seq !== sequence.current) return;
      return await action(() => seq === sequence.current);
    } catch (err) {
      announce("error", err.message || "The resume could not be saved.");
      throw err;
    } finally {
      setChanging(false);
      switching.current = false;
    }
  }

  function open(entry) {
    return run(async (active) => {
      if (current.current.historyId === entry.id) return;
      const result = await api.getResumeHistoryItem(entry.id, options);
      if (!active()) return;
      if (result.resume.revision !== entry.revision) undo.clear(entry.id);
      show(result.resume);
      remember(result.resume);
    });
  }

  function start(reset = false) {
    return run(async () => {
      const before = current.current;
      const fresh = createFreshResumeBuilderState(before, academic, { mode: "editing" });
      if (reset && before.historyId) {
        undo.record(before.historyId, before);
        write({ ...fresh, historyId: before.historyId });
      } else {
        undo.resetGroup();
        write(fresh);
      }
      await save.flush();
    });
  }

  function rename(entry, title) {
    return run(async (active) => {
      const selected = entry.id === current.current.historyId;
      const { resume } = await api.updateResumeHistory(entry.id, {
        title, revision: selected ? save.revision : entry.revision,
      }, options);
      if (!active()) return;
      if (selected) save.select(resume.revision);
      remember(resume);
    });
  }

  function duplicate(entry) {
    return run(async (active) => {
      const { resume } = await api.getResumeHistoryItem(entry.id, options);
      const copy = await api.createResumeHistory({
        clientId: newResumeId(), mutationId: createResumeItemId("copy"),
        draft: resume.draft, layout: resume.layout, title: "Copy of " + resume.name,
      }, options);
      if (!active()) return;
      remember(copy.resume);
      show(copy.resume);
    });
  }

  function versions(entry) {
    return run(async () => api.getResumeVersions(entry.id, options));
  }

  function restore(entry, version, revision) {
    return run(async (active) => {
      const result = await api.getResumeHistoryItem(entry.id, options);
      if (!active()) return;
      if (result.resume.revision !== revision) throw new Error("Reopen version history to see the latest changes.");
      show(result.resume);
      undo.record(entry.id, result.resume);
      write({ ...current.current, draft: version.draft, layout: version.layout });
      await save.flush();
    });
  }

  function remove(id) {
    const removingActive = !id || current.current.historyId === id;
    return run(async (active) => {
      if (id) await api.deleteResumeHistory(id, options);
      else await api.clearResumeHistory(options);
      if (!active()) return;
      undo.clear(id);
      setEntries((rows) => id ? rows.filter((entry) => entry.id !== id) : []);
      if (removingActive) {
        save.select(0);
        publish(createFreshResumeBuilderState(current.current, academic, { mode: "editing" }));
      }
      announce("success", id ? "Resume deleted." : "Resume history cleared.");
    }, removingActive);
  }

  function saveCopy() {
    const historyId = newResumeId();
    save.saveAsCopy(historyId);
    publish({ ...current.current, historyId, updatedAt: new Date().toISOString() });
  }

  async function exported(metadata, sourceGenerationId) {
    write({ ...current.current, ...metadata }, { sourceGenerationId });
    await save.flush();
  }

  return {
    entries, loading, error, changing, loadResumeHistory, status,
    retry: save.retry, saveCopy, edit, move, open, start, rename, duplicate, versions, restore, remove,
    exported, controls: undo.controls(builder.historyId),
  };
}

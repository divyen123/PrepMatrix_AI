import { academicProfileStorageKey } from "./academicProfileScope.js";
import { createResumeItemId } from "./resumeBuilder.js";

export function newResumeId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, "0")).join("");
}

export const savedStatus = { state: "saved", label: "All changes saved" };

export function sameResumeContent(a, b) {
  return JSON.stringify([a.draft, a.layout]) === JSON.stringify([b.draft, b.layout]);
}

// Only the active private resume may have a pending write. A document switch
// waits for flush(), including edits made while the first request was in flight.
export function createResumeAutosave({ api, profile, storage, onSaved, onStatus }) {
  const key = academicProfileStorageKey(profile, "resume-pending");
  const options = { academicProfileId: profile };
  let pending = null;
  let running = null;
  let timer;
  let backedUp = false;
  let revision = 0;
  let sentId = "";
  let offlineBase;

  function read() {
    try {
      const item = key && JSON.parse(storage?.getItem(key) || "null");
      return item?.id && item.draft && item.layout && item.mutationId ? item : null;
    } catch {
      return null;
    }
  }

  function checkpoint() {
    backedUp = false;
    if (!key || !storage) return;
    try {
      storage.setItem(key, JSON.stringify(pending));
      backedUp = true;
    } catch {
      // Keep editing in memory and warn before leaving if the browser is full.
    }
  }

  function reportError(error) {
    const offline = backedUp && (globalThis.navigator?.onLine === false || error instanceof TypeError);
    onStatus({
      state: offline ? "offline" : "failed",
      label: offline ? "Saved locally · Waiting for connection" : "Save failed",
      message: error.message,
      conflict: error.code === "RESUME_REVISION_CONFLICT" || error.status === 404,
    });
  }

  async function drain() {
    while (pending) {
      const item = pending;
      // On an offline launch we know the workspace content but not its server
      // revision. Check that content before applying the first local edit.
      if (revision === null) {
        const { resume } = await api.getResumeHistoryItem(item.id, options);
        if (!sameResumeContent(item.base, resume) && resume.mutationId !== item.mutationId) {
          throw Object.assign(new Error("This resume changed while offline. Save a copy to keep both."), {
            code: "RESUME_REVISION_CONFLICT",
          });
        }
        revision = resume.revision;
        offlineBase = undefined;
        if (item !== pending) continue;
      }
      sentId = item.mutationId;
      const { base: _base, ...body } = item;
      const result = revision === -1
        ? await api.createResumeHistory({ ...body, clientId: item.id }, options)
        : await api.updateResumeHistory(item.id, { ...body, revision }, options);
      const saved = result.resume;
      if (saved?.id !== item.id || !Number.isInteger(saved.revision)) {
        throw new Error("The server did not confirm this draft. Retry the save.");
      }
      if (result.idempotent && saved.mutationId !== sentId && saved.mutationId !== item.previousId) {
        throw Object.assign(new Error("This resume changed in another window. Save a copy to keep both."), {
          code: "RESUME_REVISION_CONFLICT",
        });
      }
      revision = saved.revision;
      // A lost response may have left an earlier create in the database.
      // Retry the newest content as an update to that same card.
      if (pending === item && saved.mutationId === sentId) {
        pending = null;
        if (read()?.mutationId === sentId) {
          try { storage.removeItem(key); } catch { /* A replay is idempotent. */ }
        }
      } else {
        if (pending === item && !result.idempotent) throw new Error("Save could not be confirmed.");
        pending = { ...pending, revision, previousId: sentId };
        checkpoint();
      }
      onSaved(saved);
    }
    sentId = "";
    onStatus(savedStatus);
  }

  function flush() {
    clearTimeout(timer);
    if (!pending || running) return running || Promise.resolve();
    onStatus({ state: "saving", label: "Saving…" });
    running = drain().catch((error) => {
      reportError(error);
      throw error;
    }).finally(() => { running = null; });
    return running;
  }

  function retry() {
    void flush().catch(() => {});
  }

  return {
    read,
    flush,
    retry,
    get revision() { return revision; },
    get pending() { return pending; },
    get backedUp() { return backedUp; },
    select(nextRevision, base) {
      if (pending) throw new Error("Save your current edits before switching resumes.");
      revision = nextRevision;
      offlineBase = base;
      sentId = "";
      onStatus(savedStatus);
    },
    recover(item, remote) {
      offlineBase = item.base;
      // If a reload interrupted a write, the server may already have accepted it.
      revision = remote?.mutationId && [item.mutationId, item.previousId].includes(remote.mutationId)
        ? remote.revision : item.revision;
      if (remote?.mutationId === item.mutationId) {
        try { if (read()?.mutationId === item.mutationId) storage.removeItem(key); } catch { /* replayable */ }
        onStatus(savedStatus);
        return;
      }
      pending = { ...item, revision };
      backedUp = true;
      retry();
    },
    queue({ historyId: id, draft, layout }, extra = {}) {
      if (!id || (pending && pending.id !== id)) throw new Error("Finish saving the current resume first.");
      pending = {
        ...pending, id, draft, layout, revision, previousId: sentId, base: offlineBase,
        mutationId: createResumeItemId("edit"), ...extra,
      };
      checkpoint();
      clearTimeout(timer);
      if (globalThis.navigator?.onLine === false) {
        reportError(new Error("Reconnect to sync this resume."));
      } else {
        onStatus({ state: "saving", label: "Saving…" });
        timer = setTimeout(retry, 800);
      }
    },
    saveAsCopy(id) {
      if (!pending || running) return;
      revision = -1;
      offlineBase = undefined;
      sentId = "";
      pending = { ...pending, id, revision, previousId: "", mutationId: createResumeItemId("edit") };
      checkpoint();
      retry();
    },
  };
}

export function createResumeUndo() {
  const histories = new Map();
  let lastGroup;
  let lastEdit = 0;
  function stack(id) {
    if (!histories.has(id)) histories.set(id, { past: [], future: [] });
    return histories.get(id);
  }
  const content = ({ draft, layout }) => ({ draft, layout });
  return {
    record(id, before, group, now = Date.now()) {
      const { past, future } = stack(id);
      if (!group || group !== lastGroup || now - lastEdit > 650 || !past.length) {
        past.push(content(before));
        if (past.length > 100) past.shift();
      }
      lastGroup = group;
      lastEdit = now;
      future.length = 0;
    },
    move(id, current, redo) {
      lastGroup = null;
      const { past, future } = stack(id);
      const next = (redo ? future : past).pop();
      if (next) (redo ? past : future).push(content(current));
      return next;
    },
    resetGroup() { lastGroup = null; },
    clear(id) { if (id) histories.delete(id); else histories.clear(); },
    controls(id) {
      const history = histories.get(id);
      return { canUndo: Boolean(history?.past.length), canRedo: Boolean(history?.future.length) };
    },
  };
}

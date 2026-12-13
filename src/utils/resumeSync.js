import * as Y from "yjs";
import { decodeBytes, encodeBytes, readSharedResume, writeSharedResume } from "./sharedResume.js";

export function connectSharedResume({ sync, checkpoint, storage, onChange, onStatus, onAccess, onHistory }) {
  const doc = new Y.Doc();
  const undo = new Y.UndoManager(doc.getMap("resume"), {
    trackedOrigins: new Set(["editor"]), captureTimeout: 650,
  });
  let lastGroup;
  function history() {
    if (undo.undoStack.length > 100) undo.undoStack.shift();
    onHistory?.({ canUndo: undo.canUndo(), canRedo: undo.canRedo() });
  }
  let version = null,
    pending = [],
    timer,
    busy = false,
    closed = false,
    ready = false;
  let value;
  let backedUp = false;
  function schedule(delay) {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(exchange, delay);
  }
  function savePending() {
    backedUp = false;
    try {
      if (pending.length) storage.setItem(checkpoint, encodeBytes(Y.mergeUpdates(pending)));
      else storage.removeItem(checkpoint);
      backedUp = pending.length > 0;
    } catch {
      /* The live connection also retains unacknowledged edits in memory. */
    }
  }
  doc.on("update", (update, origin) => {
    if (origin !== "editor" && origin !== undo) return;
    pending.push(update);
    savePending();
    onStatus("Saving…");
    // Coalesce keystrokes from the first edit. A continuously typing editor
    // still publishes changes and receives their collaborator's text.
    if (!busy && pending.length === 1) schedule(120);
  });
  async function exchange() {
    if (closed || busy) return;
    busy = true;
    const sent = pending.length;
    let delay = 1000;
    try {
      const result = await sync({
        version,
        vector: encodeBytes(Y.encodeStateVector(doc)),
        update: sent ? encodeBytes(Y.mergeUpdates(pending)) : undefined,
      });
      if (closed) return;
      if (result.delta) Y.applyUpdate(doc, decodeBytes(result.delta));
      if (!ready) {
        let recovered;
        try {
          recovered = storage.getItem(checkpoint);
        } catch {
          /* Storage may be disabled. */
        }
        if (recovered) {
          const update = decodeBytes(recovered);
          Y.applyUpdate(doc, update);
          pending.push(update);
        }
      }
      pending.splice(0, sent);
      if (sent) savePending();
      if (!ready || result.delta) {
        value = readSharedResume(doc);
        onChange(value, "remote");
      }
      ready = true;
      version = result.version;
      onAccess(result);
      onStatus(pending.length ? "Saving…" : "All changes saved");
      if (pending.length) delay = 100;
    } catch (error) {
      if (closed) return;
      if ([400, 401, 403, 404, 413].includes(error.status)) {
        closed = true;
        onChange(null);
        if ([403, 404].includes(error.status)) {
          pending.length = 0;
          savePending();
        }
        onStatus(error.message || "Shared resume unavailable.");
      } else {
        onStatus(pending.length && backedUp
          ? "Saved locally · Waiting for connection" : "Reconnecting…");
        delay = 1800;
      }
    } finally {
      busy = false;
      schedule(delay);
    }
  }
  void exchange();
  return {
    edit(producer, group) {
      if (!ready || closed) return;
      if (!group || group !== lastGroup) undo.stopCapturing();
      lastGroup = group;
      const next = producer(value);
      writeSharedResume(doc, next);
      value = { ...next, ...readSharedResume(doc) };
      onChange(value);
      history();
    },
    move(redo) {
      if (!ready || closed) return;
      undo.stopCapturing();
      if (redo) undo.redo();
      else undo.undo();
      value = { ...value, ...readSharedResume(doc) };
      onChange(value);
      history();
    },
    retry: () => schedule(0),
    close() {
      closed = true;
      clearTimeout(timer);
      if (ready && pending.length) {
        const update = encodeBytes(Y.mergeUpdates(pending));
        // Navigating to another app page can happen before the typing timer fires.
        // Replaying an acknowledged Yjs edit is safe if the tab closes mid-request.
        void sync({ version, update, vector: encodeBytes(Y.encodeStateVector(doc)) })
          .then(() => {
            if (storage.getItem(checkpoint) === update) storage.removeItem(checkpoint);
          })
          .catch(() => {});
      }
      undo.destroy();
      doc.destroy();
    },
    hasPending: () => pending.length > 0,
  };
}

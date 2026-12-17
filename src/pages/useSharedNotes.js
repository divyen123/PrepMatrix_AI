import { useEffect } from "react";
import api from "../utils/apiClient";
import { sharePath } from "../components/StudyShare";

// Poll once per board, only for active invitations. Drafts live in separate
// form state so receiving a revision cannot replace text being typed.
export function useSharedNotes(notes, setNotes, academicProfileId) {
  const revisions = JSON.stringify(Object.fromEntries(
    notes.filter(note => note.collaboration).map(({ collaboration }) => [collaboration.id, collaboration.revision]),
  ));
  useEffect(() => {
    if (revisions === "{}") return;
    const versions = JSON.parse(revisions);
    let stopped = false;
    let pending = false;
    let timeout;
    async function sync() {
      if (stopped || document.hidden || pending) return;
      clearTimeout(timeout);
      pending = true;
      try {
        const { updates } = await api.post(sharePath + "/note-updates", { versions }, { academicProfileId });
        if (stopped || !Object.keys(updates).length) return;
        setNotes(current => current.map(note => {
          const info = note.collaboration;
          if (!info || !Object.hasOwn(updates, info.id) || info.revision !== versions[info.id]) return note;
          if (updates[info.id]) return { ...note, ...updates[info.id] };
          const copy = { ...note };
          delete copy.collaboration;
          return copy;
        }));
      } catch {
        // A failed poll is not a revocation. The save endpoint also checks revisions.
      } finally {
        pending = false;
        if (!stopped) timeout = setTimeout(sync, 4000);
      }
    }
    timeout = setTimeout(sync, 4000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      stopped = true;
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [revisions, setNotes, academicProfileId]);
}

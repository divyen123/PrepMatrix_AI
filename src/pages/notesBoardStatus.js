export function getNoteWorkflowStatus(note, plannerState) {
  if (plannerState?.state === "completed") return "Resolved";
  return note?.status === "Resolved" ? "Resolved" : "Open";
}

export function notesInView(notes, view) {
  return notes.filter(note => {
    if (note.archivedAt) return view === "archive";
    if (view === "all") return true;
    if (view === "unfiled") return !note.folderId;
    return view === note.folderId;
  });
}

export function resolveNotes(notes, targets, plannerStates, resolvedAt) {
  const ids = new Set(targets.map(note => note.id));
  const tasks = new Set();
  let count = 0;
  const next = notes.map(note => {
    if (!ids.has(note.id)) return note;
    const state = plannerStates.get(note.id);
    if (getNoteWorkflowStatus(note, state) === "Resolved") return note;
    if (state?.link && state.taskName) tasks.add(state.taskName);
    count++;
    return { ...note, status: "Resolved", resolvedAt, updatedAt: resolvedAt };
  });
  return { next, tasks, count };
}

export function getNotesBoardStatusCounts(notes = [], plannerStates = new Map()) {
  return notes.reduce((counts, note) => {
    const plannerState = plannerStates.get(note?.id);
    const workflowStatus = getNoteWorkflowStatus(note, plannerState);

    if (workflowStatus === "Resolved") {
      counts.completed += 1;
    } else if (plannerState?.state === "added") {
      counts.inProcess += 1;
    } else {
      counts.open += 1;
    }

    return counts;
  }, { open: 0, completed: 0, inProcess: 0 });
}

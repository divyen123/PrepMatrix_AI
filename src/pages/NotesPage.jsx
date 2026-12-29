import StudyShare, { sharePath } from "../components/StudyShare";
import { useSharedNotes } from "./useSharedNotes";
import { noteItem } from "../utils/studyContent";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, Copy, FolderPlus, Maximize2, Minimize2, Pencil, Play, Search, Trash2, Users, X } from "lucide-react";
import NoteCard from "../components/NoteCard";
import NoteFolders from "../components/NoteFolders";
import NoteSelectionBar from "../components/NoteSelectionBar";
import { useNoteSelection } from "./useNoteSelection";
import PaperCrumple from "../components/PaperCrumple";
import NoteRichTextEditor, { NoteFormattedText } from "../components/NoteRichTextEditor";
import NoteFormattingToolbar from "../components/NoteFormattingToolbar";
import api from "../utils/apiClient";
import { getAcademicProfileExamples } from "../utils/academicProfileExamples";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import { isEditableShortcutTarget } from "../utils/appKeyboardShortcuts";
import { trimNoteRichText } from "../utils/noteRichText";
import { buildNoteCodeMatrixLaunch, normalizeCodeMatrixSnippet } from "../utils/codeMatrixNote.js";
import { CODE_MATRIX_LANGUAGES } from "../utils/codeMatrixWorkspace.js";
import {
  getNotePlannerState,
  getScheduleDateOptions,
  pruneRemovedTaskCompletions,
  removeNotesFromPlanner,
  upsertNotePlannerTask,
} from "../utils/notePlanner";
import {
  getNotesBoardStatusCounts,
  getNoteWorkflowStatus,
  notesInView,
  resolveNotes,
} from "./notesBoardStatus";
import "./NotesPage.css";

const NOTES_PER_PAGE = 12;
const SHARED_DETAILS_LIMIT = 30000;

function NoteFullscreenButton({ expanded, onToggle }) {
  const Icon = expanded ? Minimize2 : Maximize2;
  const label = expanded ? "Exit fullscreen" : "Enter fullscreen";
  return (
    <button type="button" className="note-details-close note-expand" aria-label={label} title={label}
      onMouseDown={event => event.preventDefault()} onClick={onToggle}>
      <Icon aria-hidden="true" size={16} />
    </button>
  );
}

function rankSearchMatch(fields, query) {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) return 0;

  return fields.reduce((best, field) => {
    const value = String(field || "").toLowerCase();
    if (!value.includes(cleanQuery)) return best;
    if (value === cleanQuery) return Math.max(best, 4);
    if (value.startsWith(cleanQuery)) return Math.max(best, 3);
    return Math.max(best, 2);
  }, 0);
}

function formatNoteDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.setAttribute("readonly", "");
  textArea.style.position = "fixed";
  textArea.style.opacity = "0";
  document.body.appendChild(textArea);
  textArea.select();
  const didCopy = document.execCommand("copy");
  textArea.remove();
  if (!didCopy) throw new Error("Copy is unavailable.");
}

function NotesPage({
  academicProfileDataId = "",
  completed = [],
  kidsMode = false,
  onOpenCodeMatrix,
  parentAccessGranted = true,
  userProfile = {},
  schedule = [],
  scheduleStartDate = "",
  setCompleted,
  setSchedule,
  setNotification,
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [notes, setNotes] = useState([]);
  const [folders, setFolders] = useState([]);
  const [view, setView] = useState("all");
  const archiveView = view === "archive";
  const folderNames = useMemo(() => new Map(folders.map(folder => [folder.id, folder.name])), [folders]);
  const saveChain = useRef(Promise.resolve());
  // A previous queued save can change the planner while this one is in flight.
  const planner = useRef({ schedule, setCompleted });
  useLayoutEffect(() => {
    planner.current = { schedule, setCompleted };
  }, [schedule, setCompleted]);
  useSharedNotes(notes, setNotes, academicProfileDataId);
  const [topic, setTopic] = useState("");
  const [details, setDetails] = useState("");
  const [detailsRich, setDetailsRich] = useState([]);
  const [folderAction, setFolderAction] = useState(null);
  const [noteFullscreen, setNoteFullscreen] = useState(false);
  const [filter, setFilter] = useState("All");
  const [notesPage, setNotesPage] = useState(1);
  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [notesSearchQuery, setNotesSearchQuery] = useState("");
  const [isNotesLoading, setIsNotesLoading] = useState(true);
  const [confirmClearNotes, setConfirmClearNotes] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [noteDialogDeletePending, setNoteDialogDeletePending] = useState(false);
  const [copiedNoteId, setCopiedNoteId] = useState(null);
  const [isNoteDialogEditing, setIsNoteDialogEditing] = useState(false);
  const [editNoteTopic, setEditNoteTopic] = useState("");
  const [editNoteDetails, setEditNoteDetails] = useState("");
  const [editNoteDetailsRich, setEditNoteDetailsRich] = useState([]);
  const [editShare, setEditShare] = useState(null);
  const tooLongToShare = Boolean(editShare && editNoteDetails.trim().length > SHARED_DETAILS_LIMIT);
  const [shareError, setShareError] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const savingDraftRef = useRef(false);
  const noteDetailsModalRef = useRef(null);
  const noteDetailsCloseRef = useRef(null);
  const notesLoadMoreRef = useRef(null);
  const noteEditTopicRef = useRef(null);
  const noteEditDetailsRef = useRef(null);
  const noteEditTriggerRef = useRef(null);
  const noteDialogEditingRef = useRef(false);
  const previouslyFocusedNoteRef = useRef(null);
  const noteCardRefs = useRef(new Map());
  const notesListHeadingRef = useRef(null);
  const notesDesktopSearchRef = useRef(null);
  const notesMobileSearchRef = useRef(null);
  const noteCaptureTopicRef = useRef(null);
  const noteCaptureDetailsRef = useRef(null);
  const noteUtilityDialogRef = useRef(null);
  const fullscreenControl = <NoteFullscreenButton expanded={noteFullscreen}
    onToggle={() => setNoteFullscreen(value => !value)} />;
  const exitFullscreen = useEffectEvent(() => {
    if (!noteFullscreen) return false;
    setNoteFullscreen(false);
    return true;
  });
  const curriculumExamples = useMemo(
    () => getAcademicProfileExamples(userProfile),
    [userProfile],
  );

  useEffect(() => {
    const handleNotesKeyboardShortcut = (event) => {
      if (
        event.defaultPrevented
        || event.repeat
        || event.altKey
        || event.ctrlKey
        || event.metaKey
        || event.shiftKey
        || isEditableShortcutTarget(event.target)
        || isCaptureOpen
        || isStatusOpen
        || selectedNoteId
        || document.querySelector("dialog[open]")
      ) return;

      const key = event.key.toLowerCase();
      if (key === "n") {
        event.preventDefault();
        setIsCaptureOpen(true);
        window.requestAnimationFrame(() => noteCaptureTopicRef.current?.focus({ preventScroll: true }));
        return;
      }

      if (key === "/") {
        event.preventDefault();
        const searchInput = [notesDesktopSearchRef.current, notesMobileSearchRef.current]
          .find((input) => input && input.offsetParent !== null)
          || notesDesktopSearchRef.current
          || notesMobileSearchRef.current;
        searchInput?.focus({ preventScroll: true });
        searchInput?.select?.();
      }
    };

    document.addEventListener("keydown", handleNotesKeyboardShortcut);
    return () => document.removeEventListener("keydown", handleNotesKeyboardShortcut);
  }, [isCaptureOpen, isStatusOpen, selectedNoteId]);

  useEffect(() => {
    if (!isCaptureOpen && !isStatusOpen) return;
    const previousFocus = document.activeElement;
    const releaseScrollLock = acquireDocumentScrollLock();
    const focusFrame = window.requestAnimationFrame(() => {
      const initialFocus = isCaptureOpen
        ? noteCaptureTopicRef.current
        : noteUtilityDialogRef.current?.querySelector("button");
      initialFocus?.focus({ preventScroll: true });
    });
    const handleDialogKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (savingDraftRef.current || exitFullscreen()) return;
        setIsCaptureOpen(false);
        setIsStatusOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const controls = [...(noteUtilityDialogRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [contenteditable="true"]',
      ) || [])];
      const first = controls[0];
      const last = controls.at(-1);
      if (!controls.includes(document.activeElement)
        || (event.shiftKey && document.activeElement === first)
        || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener("keydown", handleDialogKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleDialogKeyDown);
      releaseScrollLock();
      setNoteFullscreen(false);
      if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
    };
  }, [isCaptureOpen, isStatusOpen]);

  const canManageSchedule = !kidsMode || parentAccessGranted;
  const requestParentPlannerAccess = () => {
    setNotification?.("A parent PIN is needed to change the learning schedule.");
    navigate("/kids", {
      state: { parentAccess: "planner", returnTo: "/notes" },
    });
  };
  const hasPlannerLinks = (candidateNotes) => (
    removeNotesFromPlanner(schedule, candidateNotes).changed
  );

  // A pending whole-board save must finish before a folder can move its notes.
  const queueBoardWrite = write => {
    const request = saveChain.current.then(write);
    saveChain.current = request.catch(() => undefined);
    return request;
  };

  const saveNotes = async (nextNotes, removedIds = []) => {
    setNotes(nextNotes);
    try {
      await queueBoardWrite(() =>
        api.saveNotes(nextNotes, { academicProfileId: academicProfileDataId, removedIds }));
      return true;
    } catch (error) {
      setNotes(current => current === nextNotes ? notes : current);
      setNotification?.(error instanceof Error ? error.message : "Could not save notes.");
      return false;
    }
  };

  const changeView = (next) => {
    selection.clear();
    setView(next);
    setFilter("All");
    setNotesSearchQuery("");
    setNotesPage(1);
    setConfirmClearNotes(false);
  };

  // Keep the editor and its original input intact if the board write fails.
  const savePersonalDraft = async (next) => {
    if (savingDraftRef.current) return false;
    savingDraftRef.current = true;
    setSavingDraft(true);
    try {
      return await saveNotes(next);
    } finally {
      savingDraftRef.current = false;
      setSavingDraft(false);
    }
  };

  const addNote = async (event) => {
    event.preventDefault();

    const cleanTopic = topic.trim();
    const cleanDetails = details.trim();

    if (!cleanTopic && !cleanDetails) return;

    const folderId = event.currentTarget.elements.namedItem("folderId")?.value;
    const saved = await savePersonalDraft([{
      id: crypto.randomUUID(),
      ...(folderId && { folderId }),
      topic: cleanTopic || "Untitled doubt",
      leftTopics: [],
      details: cleanDetails,
      detailsRich: trimNoteRichText(detailsRich),
      status: "Open",
      createdAt: new Date().toISOString(),
    }, ...notes]);
    if (!saved) return;

    changeView(folderId || (view === "unfiled" ? "unfiled" : "all"));
    setTopic("");
    setDetails("");
    setDetailsRich([]);
    setIsCaptureOpen(false);
  };
  const openNoteDetails = (id) => {
    selection.clear();
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    noteDialogEditingRef.current = false;
    setIsNoteDialogEditing(false);
    setEditNoteTopic("");
    setEditNoteDetails("");
    setSelectedNoteId(id);
  };

  const closeNoteDetails = () => {
    if (savingDraftRef.current) return;
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    noteDialogEditingRef.current = false;
    setIsNoteDialogEditing(false);
    setEditNoteTopic("");
    setEditNoteDetails("");
    setSelectedNoteId(null);
  };

  const startEditingNote = (note) => {
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    setEditShare(note.collaboration || null);
    setShareError("");
    setEditNoteTopic(note.collaboration?.title || note.topic || "");
    setEditNoteDetails(note.details || "");
    setEditNoteDetailsRich(note.detailsRich || []);
    noteDialogEditingRef.current = true;
    setIsNoteDialogEditing(true);
    window.requestAnimationFrame(() => noteEditTopicRef.current?.focus());
  };

  const cancelEditingNote = () => {
    noteDialogEditingRef.current = false;
    setIsNoteDialogEditing(false);
    window.requestAnimationFrame(() => noteEditTriggerRef.current?.focus());
  };

  const saveEditedNote = async (event) => {
    event.preventDefault();
    if (!selectedNoteId || savingDraftRef.current || shareChanged || tooLongToShare) return;

    const cleanTopic = editNoteTopic.trim();
    const cleanDetails = codeLaunch ? editNoteDetails : editNoteDetails.trim();
    if (codeLaunch && !normalizeCodeMatrixSnippet({ ...codeLaunch, code: cleanDetails })) {
      setNotification?.("Enter code up to 50 KB before saving.");
      noteEditDetailsRef.current?.focus();
      return;
    }
    const cleanRich = trimNoteRichText(editNoteDetailsRich);
    if (!cleanTopic && !cleanDetails) {
      setNotification?.("Add a topic or details before saving.");
      noteEditTopicRef.current?.focus();
      return;
    }

    const updatedAt = new Date().toISOString();
    if (editShare) {
      savingDraftRef.current = true;
      setSavingDraft(true);
      setShareError("");
      try {
        const { content } = await api.post(sharePath + "/" + editShare.id + "/edit-note", {
          title: cleanTopic, details: cleanDetails, detailsRich: cleanRich, revision: editShare.revision,
        }, { academicProfileId: academicProfileDataId });
        setNotes(current => current.map(item => {
          if (item.id !== selectedNoteId) return item;
          const newer = item.collaboration?.revision > content.collaboration.revision;
          return { ...item, ...(!newer && content), updatedAt };
        }));
      } catch (error) {
        if (error.status === 409 && error.details?.latest) {
          const latest = error.details.latest;
          setNotes(current => current.map(item => item.id === selectedNoteId &&
            item.collaboration?.revision < latest.collaboration.revision ? { ...item, ...latest } : item));
        } else {
          setShareError(error.message || "Could not save the shared copy. Try again.");
        }
        return;
      } finally {
        savingDraftRef.current = false;
        setSavingDraft(false);
      }
    } else {
      const next = notes.map(item => item.id === selectedNoteId ? {
        ...item,
        topic: cleanTopic || "Untitled doubt",
        details: cleanDetails,
        detailsRich: cleanRich,
        updatedAt,
      } : item);
      if (!await savePersonalDraft(next)) return;
    }
    noteDialogEditingRef.current = false;
    setIsNoteDialogEditing(false);
    setNotification?.(editShare ? "Shared copy updated." : "Note updated.");
    window.requestAnimationFrame(() => noteEditTriggerRef.current?.focus());
  };

  const copyNoteDetails = async (note) => {
    const legacyTopics = Array.isArray(note.leftTopics) ? note.leftTopics.filter(Boolean) : [];
    const copyValue = codeLaunch ? note.details : [
      `Topic: ${note.topic || "Untitled note"}`,
      `Details:\n${note.details?.trim() || "No extra details added."}`,
      legacyTopics.length > 0 ? `Saved topics: ${legacyTopics.join(", ")}` : "",
    ].filter(Boolean).join("\n\n");

    try {
      await copyText(copyValue);
      setCopiedNoteId(note.id);
      setNotification?.("Note details copied.");
    } catch (error) {
      setCopiedNoteId(null);
      setNotification?.(error instanceof Error ? error.message : "Could not copy note details.");
    }
  };


  const removePlannerLinks = (notesToRemove) => {
    const removal = removeNotesFromPlanner(planner.current.schedule, notesToRemove);
    if (!removal.changed) return;

    setSchedule(removal.schedule);
    planner.current.setCompleted?.((current) => pruneRemovedTaskCompletions(
      current,
      removal.removedTaskNames,
      removal.schedule,
    ));
  };

  const deleteNotes = async (targets) => {
    if (!targets.length) return;
    if (!canManageSchedule && hasPlannerLinks(targets)) {
      requestParentPlannerAccess();
      return;
    }
    const ids = new Set(targets.map(note => note.id));
    const next = notes.filter(note => !ids.has(note.id));
    setConfirmClearNotes(false);
    setSelectedNoteId(null);
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    selection.clear();
    if (!await saveNotes(next, [...ids])) return;
    removePlannerLinks(targets);
    setNotification?.(ids.size === 1 ? "Note deleted." : ids.size + " notes deleted.");
    notesListHeadingRef.current?.focus({ preventScroll: true });
  };

  const moveNotes = async (ids, folderId) => {
    if (folderId && !folderNames.has(folderId)) return;
    const next = notes.map(note => ids.has(note.id) ? { ...note, folderId: folderId || null } : note);
    selection.clear();
    if (await saveNotes(next)) {
      setNotification?.("Moved to " + (folderNames.get(folderId) || "Unfiled") + ".");
    }
  };

  const archiveNotes = async (ids, archive) => {
    const archivedAt = archive ? new Date().toISOString() : null;
    const next = notes.map(note => ids.has(note.id) ? { ...note, archivedAt } : note);
    selection.clear();
    if (await saveNotes(next)) {
      const label = ids.size === 1 ? "Note" : ids.size + " notes";
      setNotification?.(label + (archive ? " archived." : " unarchived."));
    }
  };

  const selection = useNoteSelection(noteCardRefs, moveNotes);
  const clearSelection = selection.clear;
  useEffect(() => {
    clearSelection();
    setConfirmClearNotes(false);
  }, [academicProfileDataId, view, filter, notesSearchQuery, clearSelection]);

  const plannerStates = useMemo(() => new Map(notes.map((note) => [
    note.id,
    getNotePlannerState(note, schedule, completed, scheduleStartDate),
  ])), [completed, notes, schedule, scheduleStartDate]);
  const planNoteForDate = (note, dateKey) => {
    const currentNote = notes.find((item) => item.id === note.id);
    if (!currentNote || currentNote.status === "Resolved" || plannerStates.get(note.id)?.state === "completed") {
      return;
    }
    if (!canManageSchedule) {
      requestParentPlannerAccess();
      return;
    }
    const result = upsertNotePlannerTask(
      schedule,
      note,
      dateKey,
      scheduleStartDate,
    );
    if (!result) {
      setNotification?.("That schedule date is no longer available. Generate or refresh your schedule.");
      return;
    }

    const dateOption = getScheduleDateOptions(schedule, scheduleStartDate)
      .find((option) => option.dateKey === result.dateKey);
    const wasPlanned = Boolean(getNotePlannerState(
      note,
      schedule,
      completed,
      scheduleStartDate,
    ).link);
    const updatedAt = new Date().toISOString();

    setSchedule(result.schedule);
    saveNotes(
      notes.map((item) =>
        item.id === note.id
          ? {
              ...item,
              planned: true,
              plannedAt: item.plannedAt || updatedAt,
              plannedDate: result.dateKey,
              plannedDay: Number(result.schedule[result.targetDayIndex]?.day) || result.targetDayIndex + 1,
              plannedTask: result.task.task,
              plannerUpdatedAt: updatedAt,
              status: "Open",
            }
          : item
      )
    );
    setNotification?.(
      `${wasPlanned ? "Planner date updated" : "Doubt added to planner"}${dateOption ? ` for ${dateOption.label}` : ""}.`,
    );
  };


  const completeNotes = async (targets) => {
    const { next, tasks, count } = resolveNotes(notes, targets, plannerStates, new Date().toISOString());
    if (!count) return;
    selection.clear();
    if (!await saveNotes(next)) return;
    if (tasks.size) planner.current.setCompleted?.(current => [...new Set([...current, ...tasks])]);
    const label = count === 1 ? "Note" : count + " notes";
    setNotification?.(label + (tasks.size === 1 ? " and linked planner task completed."
      : tasks.size ? " and linked planner tasks completed." : " resolved."));
  };

  const reopenNote = async (note, plannerState) => {
    selection.clear();
    const updatedAt = new Date().toISOString();
    const next = notes.map((item) => (
      item.id === note.id
        ? {
            ...item,
            planned: Boolean(plannerState.link),
            status: "Open",
            resolvedAt: "",
            updatedAt,
          }
        : item
    ));

    if (!await saveNotes(next)) return;
    if (plannerState.taskName) {
      planner.current.setCompleted?.(current => current.filter(task => task !== plannerState.taskName));
    }
    setNotification?.(
      plannerState.link
        ? "Note and planner task reopened."
        : "Note reopened.",
    );
  };

  useEffect(() => {
    if (!selectedNoteId) return undefined;

    previouslyFocusedNoteRef.current = document.activeElement;
    const fallbackFocusElement = notesListHeadingRef.current;
    const releaseScrollLock = acquireDocumentScrollLock();
    const focusFrame = window.requestAnimationFrame(() => noteDetailsCloseRef.current?.focus());

    const handleDialogKeyDown = (event) => {
      if (event.target.closest?.("dialog.study-dialog[open]") || document.querySelector(".code-matrix-window-layer")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (savingDraftRef.current || exitFullscreen()) return;

        if (noteDialogEditingRef.current) {
          noteDialogEditingRef.current = false;
          setIsNoteDialogEditing(false);
          window.requestAnimationFrame(() => noteEditTriggerRef.current?.focus());
          return;
        }

        setNoteDialogDeletePending(false);
        setCopiedNoteId(null);
        setSelectedNoteId(null);
        return;
      }

      if (event.key !== "Tab" || !noteDetailsModalRef.current) return;
      const focusable = Array.from(noteDetailsModalRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [contenteditable="true"], select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleDialogKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleDialogKeyDown);
      releaseScrollLock();
      setNoteFullscreen(false);

      const previousElement = previouslyFocusedNoteRef.current;
      previouslyFocusedNoteRef.current = null;
      window.requestAnimationFrame(() => {
        const focusTarget = previousElement?.isConnected
          ? previousElement
          : fallbackFocusElement?.isConnected
            ? fallbackFocusElement
            : null;
        focusTarget?.focus?.();
      });
    };
  }, [selectedNoteId]);

  useEffect(() => {
    try {
      const parsed = window.pendingVoiceNote;
      window.pendingVoiceNote = null;

      if (
        !parsed?.topic
        || (parsed.academicProfileId && parsed.academicProfileId !== academicProfileDataId)
      ) return;

      const voiceNote = {
        id: crypto.randomUUID(),
        topic: parsed.topic,
        leftTopics: [],
        details: "Captured from voice assistant.",
        status: "Open",
        createdAt: new Date().toISOString(),
      };

      setNotes((current) => {
        const nextNotes = [voiceNote, ...current];
        api.saveNotes(nextNotes, { academicProfileId: academicProfileDataId }).catch((error) => {
          setNotification?.(error instanceof Error ? error.message : "Could not save notes.");
        });
        return nextNotes;
      });
      setNotification?.("Voice doubt saved to Notes.");
    } catch {
      window.pendingVoiceNote = null;
    }
  }, [academicProfileDataId, setNotification]);

  useEffect(() => {
    let isMounted = true;

    setIsNotesLoading(true);

    api.getNotes({ academicProfileId: academicProfileDataId })
      .then((payload) => {
        if (!isMounted) return;
        setNotes(payload.notes || []);
        setFolders(payload.folders || []);
      })
      .catch((error) => {
        setNotification?.(error instanceof Error ? error.message : "Could not load notes.");
      })
      .finally(() => {
        if (isMounted) setIsNotesLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [academicProfileDataId, setNotification]);

  // Open the saved copy only after this profile's notes have loaded. Consume the
  // request once so editing, closing or deleting it won't reopen the dialog.
  useEffect(() => {
    const noteId = searchParams.get("note");
    const note = notes.find(item => item.id === noteId);
    if (!noteId || isNotesLoading || !note) return;
    setView(note.archivedAt ? "archive" : note.folderId || "all");
    setSelectedNoteId(noteId);
    const remaining = new URLSearchParams(searchParams);
    remaining.delete("note");
    setSearchParams(remaining, { replace: true });
  }, [isNotesLoading, notes, searchParams, setSearchParams]);

  const scheduleDateOptions = useMemo(
    () => getScheduleDateOptions(schedule, scheduleStartDate),
    [schedule, scheduleStartDate],
  );
  const selectedNote = notes.find((note) => note.id === selectedNoteId) || null;
  const codeLaunch = useMemo(() => buildNoteCodeMatrixLaunch(selectedNote), [selectedNote]);
  const codeFile = CODE_MATRIX_LANGUAGES.find(item => item.id === codeLaunch?.language);
  const collaboration = selectedNote?.collaboration;
  const shareChanged = isNoteDialogEditing && editShare && editShare.revision !== collaboration?.revision;
  const selectedPlannerState = selectedNote
    ? plannerStates.get(selectedNote.id) || { state: "unscheduled" }
    : null;
  const selectedNoteStatus = selectedNote ? getNoteWorkflowStatus(selectedNote, selectedPlannerState) : "";
  const selectedLegacyTopics = Array.isArray(selectedNote?.leftTopics)
    ? selectedNote.leftTopics.filter(Boolean)
    : [];
  const selectedCreatedAt = formatNoteDate(selectedNote?.createdAt);
  const visibleNotes = useMemo(() => notesInView(notes, view), [notes, view]);
  const filteredNotes = useMemo(() => {
    const statusFiltered = filter === "All"
      ? visibleNotes
      : visibleNotes.filter(note => getNoteWorkflowStatus(note, plannerStates.get(note.id)) === filter);
    if (!notesSearchQuery.trim()) return statusFiltered;

    return statusFiltered
      .map((note, index) => ({
        note,
        index,
        rank: rankSearchMatch(
          [
            note.topic,
            note.details,
            folderNames.get(note.folderId),
            getNoteWorkflowStatus(note, plannerStates.get(note.id)),
            plannerStates.get(note.id)?.state,
            ...(Array.isArray(note.leftTopics) ? note.leftTopics : []),
          ],
          notesSearchQuery
        ),
      }))
      .filter((item) => item.rank > 0)
      .sort((a, b) => b.rank - a.rank || a.index - b.index)
      .map((item) => item.note);
  }, [filter, visibleNotes, notesSearchQuery, plannerStates, folderNames]);

  const selectedNotes = filteredNotes.filter(note => selection.selected.has(note.id));
  const notesTotalPages = Math.max(1, Math.ceil(filteredNotes.length / NOTES_PER_PAGE));
  const paginatedNotes = filteredNotes.slice(0, notesPage * NOTES_PER_PAGE);

  useEffect(() => {
    const loadMore = notesLoadMoreRef.current;
    if (!loadMore || notesPage >= notesTotalPages || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNotesPage((current) => Math.min(current + 1, notesTotalPages));
      }
    }, { rootMargin: "240px 0px" });

    observer.observe(loadMore);
    return () => observer.disconnect();
  }, [notesPage, notesTotalPages]);

  useEffect(() => {
    setNotesPage(1);
  }, [filter, notesSearchQuery]);

  useEffect(() => {
    setNotesPage((current) => Math.min(current, notesTotalPages));
  }, [notesTotalPages]);

  const {
    open: openCount,
    completed: completedCount,
    inProcess: inProcessCount,
  } = getNotesBoardStatusCounts(visibleNotes, plannerStates);

  return (
    <section className="page-stack notes-page">
      <section className={`card notes-list-card${confirmClearNotes ? " is-confirming-clear" : ""}`}>
        <div className="notes-list-header">
          <div>
            <h3 ref={notesListHeadingRef} tabIndex={-1}>Saved notes</h3>
          </div>

          <div className="notes-actions">
            <div className="notes-search-filter-row">
              {notes.length > 0 && (
                <label className="stored-search-field notes-desktop-search">
                  <Search size={16} />
                  <input
                    aria-label="Search stored notes"
                    onChange={(event) => setNotesSearchQuery(event.target.value)}
                    placeholder="Search by topic, details, or saved topic"
                    type="search"
                    value={notesSearchQuery}
                    ref={notesDesktopSearchRef}
                  />
                </label>
              )}
              <select
                aria-label="Filter notes"
                className="notes-filter-select"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="All">All statuses</option>
                <option value="Open">Open</option>
                <option value="Resolved">Resolved</option>
              </select>
              <div className="notes-list-utilities">
                <button
                  aria-label={`View board status for ${visibleNotes.length} ${visibleNotes.length === 1 ? "note" : "notes"}`}
                  className="notes-status-button"
                  onClick={() => setIsStatusOpen(true)}
                  title="View board status"
                  type="button"
                >
                  <strong>{visibleNotes.length}</strong>
                </button>
                <button
                  className="primary-btn notes-add-btn"
                  onClick={() => setIsCaptureOpen(true)}
                  type="button"
                >
                  <Pencil aria-hidden="true" size={13} /> Add note
                </button>
                <button
                  className="primary-btn notes-add-btn"
                  disabled={isNotesLoading}
                  onClick={() => setFolderAction({ type: "Create" })}
                  type="button"
                >
                  <FolderPlus aria-hidden="true" size={14} /> New folder
                </button>
                {filteredNotes.length > 0 && !selectedNotes.length && (confirmClearNotes ? (
                  <div className="notes-clear-confirm-inline inline-destructive-confirm" role="group" aria-label="Confirm clearing notes in this view">
                    <span className="compact-confirm-copy">Delete {filteredNotes.length}{filteredNotes.some(note => note.collaboration?.role === "owner") ? " and stop sharing" : ""}?</span>
                    <div className="compact-confirm-actions">
                      <button
                        aria-label="Confirm clearing notes in this view"
                        className="compact-confirm-btn is-confirm"
                        onClick={() => deleteNotes(filteredNotes)}
                        title="Confirm clear all"
                        type="button"
                      >
                        <Check aria-hidden="true" size={13} />
                      </button>
                      <button
                        aria-label="Cancel clearing stored notes"
                        className="compact-confirm-btn is-cancel"
                        onClick={() => setConfirmClearNotes(false)}
                        title="Cancel"
                        type="button"
                      >
                        <X aria-hidden="true" size={13} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    aria-label="Delete all notes in this view"
                    className="notes-clear-all-btn"
                    onClick={() => setConfirmClearNotes(true)}
                    title="Delete all notes in this view"
                    type="button"
                  >
                    <Trash2 aria-hidden="true" size={15} />
                  </button>
                ))}
              </div>
            </div>
          </div>
          {notes.length > 0 && (
            <label className="stored-search-field notes-mobile-search">
              <Search size={16} />
              <input
                aria-label="Search stored notes"
                onChange={(event) => setNotesSearchQuery(event.target.value)}
                placeholder="Search by topic, details, or saved topic"
                type="search"
                value={notesSearchQuery}
                ref={notesMobileSearchRef}
              />
            </label>
          )}
        </div>


        {!isNotesLoading && <NoteFolders
          action={folderAction} setAction={setFolderAction} queueBoardWrite={queueBoardWrite}
          notes={notes} folders={folders} view={view} onView={changeView}
          onOpen={openNoteDetails} destination={selection.drag?.destination}
          profileId={academicProfileDataId}
          onSaved={(nextFolders, removedId, movedIds) => {
            setFolders(nextFolders);
            if (movedIds) {
              const created = nextFolders.at(-1);
              const moving = new Set(movedIds);
              setNotes(current => current.map(note => moving.has(note.id) ? { ...note, folderId: created.id } : note));
              selection.clear();
              setNotification?.("Moved to " + created.name + ".");
            } else if (removedId) {
              setNotes(current => current.map(note => note.folderId === removedId ? { ...note, folderId: null } : note));
              changeView("all");
            } else if (archiveView) changeView("all");
          }}
        />}

        {isNotesLoading ? (
          <p className="empty-state">Loading stored notes...</p>
        ) : filteredNotes.length === 0 ? (
          <p className="empty-state">{visibleNotes.length ? "No stored notes match your search or filter."
            : archiveView ? "No archived notes yet."
              : folderNames.has(view) ? "This folder is empty. Add a note here or drag notes into it from All notes."
                : view === "unfiled" ? "No unfiled notes." : "No notes here yet."}</p>
        ) : (
          <div className="notes-list-grid" onPointerDown={selection.onPointerDown}
            data-selecting={selection.highlighted.size > 0 || undefined}>
            {paginatedNotes.map((note) => {
              const plannerState = plannerStates.get(note.id) || { state: "unscheduled" };
              const completed = getNoteWorkflowStatus(note, plannerState) === "Resolved";
              return (
                <NoteCard key={note.id} note={note} completed={completed}
                  ref={node => {
                    if (node) noteCardRefs.current.set(note.id, node);
                    else noteCardRefs.current.delete(note.id);
                  }}
                  folder={view !== note.folderId ? folderNames.get(note.folderId) : undefined}
                  selected={selection.highlighted.has(note.id)} selecting={selection.selected.size > 0}
                  onToggle={() => selection.toggle(note.id)} onOpen={() => openNoteDetails(note.id)}
                  plannerState={plannerState} dates={scheduleDateOptions}
                  canManageSchedule={canManageSchedule} onRequestAccess={requestParentPlannerAccess}
                  onPlan={date => planNoteForDate(note, date)}
                  onCompletion={() => completed ? reopenNote(note, plannerState) : completeNotes([note])}
                  onArchive={() => archiveNotes(new Set([note.id]), !archiveView)}
                  onDelete={() => deleteNotes([note])} />
              );
            })}
          </div>
        )}

        {notesPage < notesTotalPages && (
          <div className="notes-load-more" ref={notesLoadMoreRef}>
            <button onClick={() => setNotesPage((current) => Math.min(current + 1, notesTotalPages))} type="button">
              Show more notes
            </button>
          </div>
        )}
        {selectedNotes.length > 0 && !selection.drag && (
          <NoteSelectionBar key={JSON.stringify(selectedNotes.map(note => note.id))}
            notes={selectedNotes} folders={folders} archived={archiveView}
            canResolve={selectedNotes.some(note => getNoteWorkflowStatus(note, plannerStates.get(note.id)) !== "Resolved")}
            onAll={() => selection.setSelected(new Set(filteredNotes.map(note => note.id)))}
            onClear={selection.clear} onResolve={() => completeNotes(selectedNotes)}
            onArchive={() => archiveNotes(selection.selected, !archiveView)}
            onMove={id => moveNotes(selection.selected, id === "unfiled" ? "" : id)}
            onNewFolder={() => setFolderAction({ type: "Create", noteIds: selectedNotes.map(note => note.id) })}
            onDelete={() => deleteNotes(selectedNotes)} />
        )}
      </section>

      {selection.drag && createPortal(
        selection.drag.rect ? <div aria-hidden="true" className="note-marquee" style={selection.drag.rect} />
          : <div aria-hidden="true" className="note-moving" style={{ left: selection.drag.x, top: selection.drag.y }}>
            {selection.drag.ids.size} {selection.drag.ids.size === 1 ? "note" : "notes"}
          </div>, document.body,
      )}

      {selectedNote && typeof document !== "undefined" && createPortal(
        <div
          className="note-details-overlay note-opened-overlay"
          data-fullscreen={noteFullscreen || undefined}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeNoteDetails();
          }}
          role="presentation"
        >
          <PaperCrumple
            aria-describedby={isNoteDialogEditing ? "note-edit-help" : "note-details-description"}
            aria-labelledby="note-details-title"
            aria-modal="true"
            className="note-details-dialog note-opened-dialog"
            dialogRef={noteDetailsModalRef}
            disabled={isNoteDialogEditing || noteDialogDeletePending || noteFullscreen}
            id="note-details-dialog"
            onDismiss={closeNoteDetails}
            role="dialog"
          >
            <header className="note-details-header">
              <div className="note-details-chips">
                {selectedNoteStatus === "Resolved" && <span className="note-completed">Completed</span>}
                {selectedCreatedAt ? (
                  <time dateTime={selectedNote.createdAt}>Saved {selectedCreatedAt}</time>
                ) : null}
              </div>
              {fullscreenControl}
              <button
                aria-label="Close note details"
                className="note-details-close"
                disabled={savingDraft}
                onClick={closeNoteDetails}
                ref={noteDetailsCloseRef}
                title="Close"
                type="button"
              >
                <X aria-hidden="true" size={17} />
              </button>
            </header>

            <div className="note-details-heading">
              <h2 id="note-details-title">
                {isNoteDialogEditing
                  ? (editNoteTopic.trim() || "Untitled note") + (editShare ? " with " + editShare.partner : "")
                  : selectedNote.topic || "Untitled note"}
              </h2>
              {collaboration && <small className="note-shared-info">
                <Users size={14} aria-hidden="true"/> Shared copy · Both of you can edit the title and details
              </small>}
            </div>

            <section
              className={`note-details-content${isNoteDialogEditing ? " is-editing" : ""}`}
              aria-labelledby="note-details-content-title"
            >
              <div className="note-details-content-head">
                <h3 id="note-details-content-title">{isNoteDialogEditing ? "Edit note" : codeFile?.file || "Details"}</h3>
                {!isNoteDialogEditing && <div className="note-dialog-actions">
                  {codeLaunch && !kidsMode && onOpenCodeMatrix && (
                    <button type="button" className="note-dialog-button is-execute" aria-haspopup="dialog"
                      title="Execute in CodeMatrix" onClick={() => onOpenCodeMatrix(codeLaunch)}>
                      <Play aria-hidden="true" size={12} fill="currentColor" />Execute
                    </button>
                  )}
                  <button
                    aria-label={copiedNoteId === selectedNote.id ? "Note details copied" : "Copy note details"}
                    className={`note-dialog-button is-copy${copiedNoteId === selectedNote.id ? " is-copied" : ""}`}
                    onClick={() => copyNoteDetails(selectedNote)}
                    title="Copy note details"
                    type="button"
                  >
                    <Copy aria-hidden="true" size={17} />
                  </button>
                </div>}
              </div>

              {isNoteDialogEditing ? (
                <form className="note-details-edit-form" id="note-details-edit-form" onSubmit={saveEditedNote}>
                  {shareChanged && <div className="note-revision" role="alert">
                    {collaboration ? <>
                      <strong>The shared copy changed. Your draft is still below.</strong>
                      <details open>
                        <summary>Latest version · {collaboration.title}</summary>
                        <p>{selectedNote.details}</p>
                      </details>
                      <div>
                        <button type="button" className="note-dialog-button is-cancel" onClick={() => startEditingNote(selectedNote)}>Use latest</button>
                        <button type="button" className="note-dialog-button is-cancel" onClick={() => setEditShare(collaboration)}>Keep my draft</button>
                      </div>
                    </> : <>
                      <strong>Sharing ended. Further changes will stay in your Notes.</strong>
                      <button type="button" className="note-dialog-button is-cancel" onClick={() => {
                        setEditNoteTopic(editNoteTopic + " with " + editShare.partner);
                        setEditShare(null);
                        setShareError("");
                      }}>Continue privately</button>
                    </>}
                  </div>}
                  <label className="note-details-edit-field">
                    <span>Topic</span>
                    <input
                      disabled={savingDraft}
                      maxLength={editShare ? 180 : undefined}
                      required={!!editShare}
                      onChange={(event) => setEditNoteTopic(event.target.value)}
                      placeholder={curriculumExamples.noteTopicPlaceholder}
                      ref={noteEditTopicRef}
                      type="text"
                      value={editNoteTopic}
                    />
                  </label>

                  <div className="note-details-edit-field note-body-field">
                    <div className="note-editor-tools">
                      <label id="note-edit-label" htmlFor="note-edit-details">{codeFile?.file || "Details"}</label>
                      {!codeLaunch && <NoteFormattingToolbar editorRef={noteEditDetailsRef} disabled={savingDraft} />}
                    </div>
                    {codeLaunch ? (
                      <textarea id="note-edit-details" ref={noteEditDetailsRef} className="note-rich-text-editor note-code"
                        disabled={savingDraft} spellCheck={false} value={editNoteDetails}
                        onChange={event => setEditNoteDetails(event.target.value)} />
                    ) : <NoteRichTextEditor
                      key={editShare?.revision ?? "private"}
                      id="note-edit-details"
                      ref={noteEditDetailsRef}
                      aria-labelledby="note-edit-label"
                      aria-required={!!editShare}
                      aria-invalid={tooLongToShare}
                      disabled={savingDraft}
                      initialText={editNoteDetails}
                      initialRichText={editNoteDetailsRich}
                      onChange={({ text, richText }) => {
                        setEditNoteDetails(text);
                        setEditNoteDetailsRich(richText);
                      }}
                      placeholder="Write what confused you, where to revise, or what to ask later"
                    />}
                  </div>

                  <p className="note-details-edit-help" id="note-edit-help">
                    {editShare ? "Status and planner details are private to you." : "Status and planner details stay unchanged."}
                  </p>
                  {tooLongToShare && <p className="note-share-error" role="alert">
                    Shared notes allow 30,000 characters. Remove {editNoteDetails.trim().length - SHARED_DETAILS_LIMIT} to save.
                  </p>}
                  {shareError && !shareChanged && <p className="note-share-error" role="alert">{shareError}</p>}
                </form>
              ) : codeLaunch ? (
                <p className="note-code" id="note-details-description">{codeLaunch.code}</p>
              ) : (
                <p className={selectedNote.details ? "" : "is-empty"} id="note-details-description">
                  <NoteFormattedText
                    richText={selectedNote.detailsRich}
                    text={selectedNote.details || "No extra details added."}
                  />
                </p>
              )}
              {!isNoteDialogEditing && codeLaunch?.webFiles && CODE_MATRIX_LANGUAGES.map(({ id, file }) =>
                Object.hasOwn(codeLaunch.webFiles, id) && (
                  <details className="note-web-file" key={id}>
                    <summary>{file}</summary>
                    <pre className="note-code">{codeLaunch.webFiles[id] || "Empty file"}</pre>
                  </details>
                ))}
            </section>

            {selectedLegacyTopics.length > 0 ? (
              <section className="note-details-saved-topics" aria-labelledby="note-details-topics-title">
                <h3 id="note-details-topics-title">Saved topics</h3>
                <div>
                  {selectedLegacyTopics.map((item) => (
                    <span key={`${selectedNote.id}-dialog-${item}`}>{item}</span>
                  ))}
                </div>
              </section>
            ) : null}

            <footer className={`note-details-footer${noteDialogDeletePending ? " is-confirming" : ""}${isNoteDialogEditing ? " is-editing" : ""}`}>
              {/* Keep Edit and Save changes on different DOM nodes so opening the editor cannot submit it. */}
              {isNoteDialogEditing ? (
                <div key="editing" className="note-dialog-edit-actions">
                  <button
                    className="note-dialog-button is-cancel"
                    disabled={savingDraft}
                    onClick={cancelEditingNote}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className="note-dialog-button is-save"
                    disabled={savingDraft || tooLongToShare || (editShare ? !!shareChanged || !editNoteTopic.trim() || !editNoteDetails.trim()
                      : !editNoteTopic.trim() && !editNoteDetails.trim())}
                    form="note-details-edit-form"
                    type="submit"
                  >
                    <Check aria-hidden="true" size={14} />
                    {savingDraft ? "Saving…" : "Save changes"}
                  </button>
                </div>
              ) : noteDialogDeletePending ? (
                <div className="note-dialog-delete-confirm" role="group" aria-label={`Confirm deleting ${selectedNote.topic}`}>
                  <span>{collaboration?.role === "owner" ? "Delete this copy and stop sharing?" : "Delete this note?"}</span>
                  <div>
                    <button
                      className="note-dialog-button is-cancel"
                      autoFocus
                      onClick={() => setNoteDialogDeletePending(false)}
                      type="button"
                    >
                      Cancel
                    </button>
                    <button
                      className="note-dialog-button is-confirm"
                      onClick={() => deleteNotes([selectedNote])}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={14} />
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <div className="note-dialog-actions">
                  {!kidsMode && (collaboration ? (
                    <button type="button" className="note-dialog-button is-edit"
                      aria-label={collaboration.role === "owner" ? "Manage sharing" : "View shared link"}
                      title={collaboration.role === "owner" ? "Manage sharing" : "View shared link"}
                      onClick={() => navigate("/shared/" + collaboration.id)}>
                      <Users aria-hidden="true" size={14}/>
                    </button>
                  ) : (
                    <StudyShare compact className="note-dialog-button is-edit" iconSize={14}
                      label="Share note" item={() => noteItem(selectedNote)}
                      onCreated={({ note }) => {
                        if (note) setNotes(current => [note, ...current]);
                      }}/>
                  ))}
                  <button
                    aria-label="Edit note"
                    className="note-dialog-button is-edit"
                    onClick={() => startEditingNote(selectedNote)}
                    ref={noteEditTriggerRef}
                    title="Edit note"
                    type="button"
                  >
                    <Pencil aria-hidden="true" size={14} />
                  </button>
                  <button
                    className="note-dialog-button is-delete"
                    onClick={() => setNoteDialogDeletePending(true)}
                    type="button"
                  >
                    <Trash2 aria-hidden="true" size={14} />
                    Delete note
                  </button>
                </div>
              )}
            </footer>
          </PaperCrumple>
        </div>,
        document.body,
      )}

      {isCaptureOpen && createPortal(
        <div
          className="note-details-overlay notes-dialog-overlay"
          data-fullscreen={noteFullscreen || undefined}
          onMouseDown={(event) => {
            if (!savingDraft && event.target === event.currentTarget) setIsCaptureOpen(false);
          }}
          role="presentation"
        >
          <form
            aria-labelledby="note-capture-title"
            aria-modal="true"
            aria-busy={savingDraft}
            inert={savingDraft}
            className="note-details-dialog notes-form-card notes-modal-card"
            onSubmit={addNote}
            ref={noteUtilityDialogRef}
            role="dialog"
          >
            <div className="notes-dialog-header">
              <div>
                <h3 id="note-capture-title">Add a study note</h3>
              </div>
              {fullscreenControl}
              <button aria-label="Close" className="note-details-close" onClick={() => setIsCaptureOpen(false)} type="button">
                <X size={17} />
              </button>
            </div>

            <label className="field-stack">
              Topic
              <input
                onChange={(event) => setTopic(event.target.value)}
                placeholder={curriculumExamples.noteTopicPlaceholder}
                ref={noteCaptureTopicRef}
                type="text"
                value={topic}
              />
            </label>

            <div className="field-stack note-body-field">
              <label htmlFor="note-capture-details">Details</label>
              <NoteRichTextEditor
                aria-label="Details"
                id="note-capture-details"
                initialText={details}
                initialRichText={detailsRich}
                onChange={({ text, richText }) => {
                  setDetails(text);
                  setDetailsRich(richText);
                }}
                placeholder="Write what confused you, where to revise, or what to ask later"
                ref={noteCaptureDetailsRef}
              />
            </div>

            {folders.length > 0 && (
              <label className="field-stack">
                Folder
                <select name="folderId" defaultValue={folderNames.has(view) ? view : ""}>
                  <option value="">Unfiled</option>
                  {folders.map(folder => <option value={folder.id} key={folder.id}>{folder.name}</option>)}
                </select>
              </label>
            )}
            <div className="notes-form-row">
              <NoteFormattingToolbar editorRef={noteCaptureDetailsRef} />
              <button disabled={savingDraft} className="primary-btn notes-capture-save" type="submit">Save</button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {isStatusOpen && createPortal(
        <div
          className="note-details-overlay notes-dialog-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsStatusOpen(false);
          }}
          role="presentation"
        >
          <article
            aria-labelledby="note-status-title"
            aria-modal="true"
            className="note-details-dialog notes-summary-card notes-modal-card"
            ref={noteUtilityDialogRef}
            role="dialog"
          >
            <div className="notes-dialog-header">
              <div>
                <span className="section-tag">Board status</span>
                <h3 id="note-status-title">Doubt metrics</h3>
              </div>
              <button aria-label="Close" className="note-details-close" onClick={() => setIsStatusOpen(false)} type="button">
                <X size={17} />
              </button>
            </div>
            <div className="notes-stat-grid">
              <div>
                <strong>{openCount}</strong>
                <span>Open doubts</span>
              </div>
              <div>
                <strong>{completedCount}</strong>
                <span>Completed</span>
              </div>
              <div>
                <strong>{inProcessCount}</strong>
                <span>In process</span>
              </div>
            </div>
          </article>
        </div>,
        document.body
      )}
    </section>
  );
}

export default NotesPage;


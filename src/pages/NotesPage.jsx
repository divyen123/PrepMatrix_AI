import StudyShare, { sharePath } from "../components/StudyShare";
import { useSharedNotes } from "./useSharedNotes";
import { noteItem } from "../utils/studyContent";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarDays, Check, Copy, Pencil, Redo2, Search, Trash2, Users, X } from "lucide-react";
import PaperCrumple from "../components/PaperCrumple";
import NoteRichTextEditor, { NoteFormattedText } from "../components/NoteRichTextEditor";
import NoteFormattingToolbar from "../components/NoteFormattingToolbar";
import api from "../utils/apiClient";
import { getAcademicProfileExamples } from "../utils/academicProfileExamples";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import { isEditableShortcutTarget } from "../utils/appKeyboardShortcuts";
import { trimNoteRichText } from "../utils/noteRichText";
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
} from "./notesBoardStatus";
import "./NotesPage.css";

const NOTES_PER_PAGE = 12;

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
  useSharedNotes(notes, setNotes, academicProfileDataId);
  const [topic, setTopic] = useState("");
  const [details, setDetails] = useState("");
  const [detailsRich, setDetailsRich] = useState([]);
  const [priority, setPriority] = useState("Medium");
  const [filter, setFilter] = useState("All");
  const [notesPage, setNotesPage] = useState(1);
  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [notesSearchQuery, setNotesSearchQuery] = useState("");
  const [isNotesLoading, setIsNotesLoading] = useState(true);
  const [confirmClearNotes, setConfirmClearNotes] = useState(false);
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState(null);
  const [plannerMenuNoteId, setPlannerMenuNoteId] = useState(null);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [noteDialogDeletePending, setNoteDialogDeletePending] = useState(false);
  const [copiedNoteId, setCopiedNoteId] = useState(null);
  const [isNoteDialogEditing, setIsNoteDialogEditing] = useState(false);
  const [editNoteTopic, setEditNoteTopic] = useState("");
  const [editNoteDetails, setEditNoteDetails] = useState("");
  const [editNotePriority, setEditNotePriority] = useState("Medium");
  const [editShare, setEditShare] = useState(null);
  const [shareError, setShareError] = useState("");
  const [savingShare, setSavingShare] = useState(false);
  const savingShareRef = useRef(false);
  const noteDetailsModalRef = useRef(null);
  const noteDetailsCloseRef = useRef(null);
  const notesLoadMoreRef = useRef(null);
  const noteEditTopicRef = useRef(null);
  const noteEditTriggerRef = useRef(null);
  const noteDialogEditingRef = useRef(false);
  const previouslyFocusedNoteRef = useRef(null);
  const deleteTriggerRefs = useRef(new Map());
  const noteCardRefs = useRef(new Map());
  const notesListHeadingRef = useRef(null);
  const notesDesktopSearchRef = useRef(null);
  const notesMobileSearchRef = useRef(null);
  const noteCaptureTopicRef = useRef(null);
  const noteCaptureDetailsRef = useRef(null);
  const noteUtilityDialogRef = useRef(null);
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
      if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
    };
  }, [isCaptureOpen, isStatusOpen]);

  const canManageSchedule = !kidsMode || parentAccessGranted;
  const requestParentPlannerAccess = () => {
    setPlannerMenuNoteId(null);
    setNotification?.("A parent PIN is needed to change the learning schedule.");
    navigate("/kids", {
      state: { parentAccess: "planner", returnTo: "/notes" },
    });
  };
  const hasPlannerLinks = (candidateNotes) => (
    removeNotesFromPlanner(schedule, candidateNotes).changed
  );

  const saveNotes = (nextNotes, removedIds = []) => {
    setNotes(nextNotes);
    api.saveNotes(nextNotes, { academicProfileId: academicProfileDataId, removedIds }).catch((error) => {
      setNotification?.(error instanceof Error ? error.message : "Could not save notes.");
    });
  };

  const addNoteObject = (nextNote) => {
    saveNotes([nextNote, ...notes]);
  };

  const addNote = (event) => {
    event.preventDefault();

    const cleanTopic = topic.trim();
    const cleanDetails = details.trim();

    if (!cleanTopic && !cleanDetails) return;

    addNoteObject({
      id: crypto.randomUUID(),
      topic: cleanTopic || "Untitled doubt",
      leftTopics: [],
      details: cleanDetails,
      detailsRich: trimNoteRichText(detailsRich),
      priority,
      status: "Open",
      createdAt: new Date().toISOString(),
    });

    setTopic("");
    setDetails("");
    setDetailsRich([]);
    setPriority("Medium");
    setIsCaptureOpen(false);
  };
  const openNoteDetails = (id) => {
    setPlannerMenuNoteId(null);
    setPendingDeleteNoteId(null);
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    noteDialogEditingRef.current = false;
    setIsNoteDialogEditing(false);
    setEditNoteTopic("");
    setEditNoteDetails("");
    setEditNotePriority("Medium");
    setSelectedNoteId(id);
  };

  const closeNoteDetails = () => {
    if (savingShareRef.current) return;
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    noteDialogEditingRef.current = false;
    setIsNoteDialogEditing(false);
    setEditNoteTopic("");
    setEditNoteDetails("");
    setEditNotePriority("Medium");
    setSelectedNoteId(null);
  };

  const startEditingNote = (note) => {
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    setEditShare(note.collaboration || null);
    setShareError("");
    setEditNoteTopic(note.collaboration?.title || note.topic || "");
    setEditNoteDetails(note.details || "");
    setEditNotePriority(["Low", "Medium", "High"].includes(note.priority) ? note.priority : "Medium");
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
    if (!selectedNoteId || savingShareRef.current || shareChanged) return;

    const cleanTopic = editNoteTopic.trim();
    const cleanDetails = editNoteDetails.trim();
    if (!cleanTopic && !cleanDetails) {
      setNotification?.("Add a topic or details before saving.");
      noteEditTopicRef.current?.focus();
      return;
    }

    const updatedAt = new Date().toISOString();
    if (editShare) {
      savingShareRef.current = true;
      setSavingShare(true);
      setShareError("");
      try {
        const { content } = await api.post(sharePath + "/" + editShare.id + "/edit-note", {
          title: cleanTopic, details: cleanDetails, priority: editNotePriority, revision: editShare.revision,
        }, { academicProfileId: academicProfileDataId });
        setNotes(current => current.map(item => {
          if (item.id !== selectedNoteId) return item;
          const newer = item.collaboration?.revision > content.collaboration.revision;
          return { ...item, ...(!newer && content), priority: editNotePriority, updatedAt };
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
        savingShareRef.current = false;
        setSavingShare(false);
      }
    } else saveNotes(notes.map((item) => (
      item.id === selectedNoteId
        ? {
            ...item,
            topic: cleanTopic || "Untitled doubt",
            details: cleanDetails,
            detailsRich: cleanDetails === (item.details || "").trim() ? item.detailsRich : [],
            priority: ["Low", "Medium", "High"].includes(editNotePriority)
              ? editNotePriority
              : "Medium",
            updatedAt,
          }
        : item
    )));
    noteDialogEditingRef.current = false;
    setIsNoteDialogEditing(false);
    setNotification?.(editShare ? "Shared copy updated." : "Note updated.");
    window.requestAnimationFrame(() => noteEditTriggerRef.current?.focus());
  };

  const copyNoteDetails = async (note) => {
    const legacyTopics = Array.isArray(note.leftTopics) ? note.leftTopics.filter(Boolean) : [];
    const copyValue = [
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


  const cancelDeleteNote = (id) => {
    setPendingDeleteNoteId(null);
    window.requestAnimationFrame(() => deleteTriggerRefs.current.get(id)?.focus());
  };

  const removePlannerLinks = (notesToRemove) => {
    const removal = removeNotesFromPlanner(schedule, notesToRemove);
    if (!removal.changed) return;

    setSchedule(removal.schedule);
    setCompleted?.((current) => pruneRemovedTaskCompletions(
      current,
      removal.removedTaskNames,
      removal.schedule,
    ));
  };

  const deleteNote = (id) => {
    const noteToDelete = notes.find((note) => note.id === id);
    if (noteToDelete && !canManageSchedule && hasPlannerLinks([noteToDelete])) {
      requestParentPlannerAccess();
      return;
    }
    const nextNotes = notes.filter((note) => note.id !== id);
    if (noteToDelete) removePlannerLinks([noteToDelete]);
    saveNotes(nextNotes, [id]);
    setPendingDeleteNoteId(null);
    setPlannerMenuNoteId((current) => (current === id ? null : current));
    setSelectedNoteId((current) => (current === id ? null : current));
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    if (nextNotes.length === 0) setConfirmClearNotes(false);
    setNotification?.("Note deleted.");
    window.requestAnimationFrame(() => notesListHeadingRef.current?.focus());
  };

  const clearAllNotes = () => {
    if (notes.length === 0) return;
    if (!canManageSchedule && hasPlannerLinks(notes)) {
      requestParentPlannerAccess();
      return;
    }
    removePlannerLinks(notes);
    setConfirmClearNotes(false);
    setPendingDeleteNoteId(null);
    setPlannerMenuNoteId(null);
    setSelectedNoteId(null);
    setNoteDialogDeletePending(false);
    setCopiedNoteId(null);
    saveNotes([], notes.map(note => note.id));
    setFilter("All");
    setNotesSearchQuery("");
    setNotification?.("Stored notes cleared.");
  };

  const plannerStates = useMemo(() => new Map(notes.map((note) => [
    note.id,
    getNotePlannerState(note, schedule, completed, scheduleStartDate),
  ])), [completed, notes, schedule, scheduleStartDate]);
  const planNoteForDate = (note, dateKey) => {
    const currentNote = notes.find((item) => item.id === note.id);
    if (!currentNote || currentNote.status === "Resolved" || plannerStates.get(note.id)?.state === "completed") {
      setPlannerMenuNoteId(null);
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
    setPlannerMenuNoteId(null);
    window.requestAnimationFrame(() => {
      noteCardRefs.current.get(note.id)?.querySelector(".note-plan-action")?.focus();
    });
    setNotification?.(
      `${wasPlanned ? "Planner date updated" : "Doubt added to planner"}${dateOption ? ` for ${dateOption.label}` : ""}.`,
    );
  };


  const completeNote = (note, plannerState) => {
    if (getNoteWorkflowStatus(note, plannerState) === "Resolved") return;

    const resolvedAt = new Date().toISOString();
    if (plannerState.link && plannerState.taskName) {
      setCompleted?.((current) => (
        current.includes(plannerState.taskName)
          ? current
          : [...current, plannerState.taskName]
      ));
    }

    saveNotes(notes.map((item) => (
      item.id === note.id
        ? {
            ...item,
            status: "Resolved",
            resolvedAt,
            updatedAt: resolvedAt,
          }
        : item
    )));
    setPlannerMenuNoteId(null);
    setNotification?.(
      plannerState.link && plannerState.taskName
        ? "Note and planner task marked as completed."
        : "Note marked as completed.",
    );
  };
  const reopenNote = (note, plannerState) => {
    if (plannerState.taskName) {
      setCompleted?.((current) => current.filter((task) => task !== plannerState.taskName));
    }

    const updatedAt = new Date().toISOString();
    saveNotes(notes.map((item) => (
      item.id === note.id
        ? {
            ...item,
            planned: Boolean(plannerState.link),
            status: "Open",
            resolvedAt: "",
            updatedAt,
          }
        : item
    )));

    setPlannerMenuNoteId(null);
    setNotification?.(
      plannerState.link
        ? "Note and planner task reopened."
        : "Note reopened.",
    );
  };

  useEffect(() => {
    if (!plannerMenuNoteId) return undefined;

    const closeWhenClickingOutside = (event) => {
      const openCard = noteCardRefs.current.get(plannerMenuNoteId);
      if (openCard && !openCard.contains(event.target)) setPlannerMenuNoteId(null);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      setPlannerMenuNoteId(null);
      window.requestAnimationFrame(() => {
        noteCardRefs.current.get(plannerMenuNoteId)?.querySelector(".note-plan-action")?.focus();
      });
    };

    document.addEventListener("pointerdown", closeWhenClickingOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeWhenClickingOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [plannerMenuNoteId]);

  useEffect(() => {
    if (!selectedNoteId) return undefined;

    previouslyFocusedNoteRef.current = document.activeElement;
    const fallbackFocusElement = notesListHeadingRef.current;
    const releaseScrollLock = acquireDocumentScrollLock();
    const focusFrame = window.requestAnimationFrame(() => noteDetailsCloseRef.current?.focus());

    const handleDialogKeyDown = (event) => {
      if (event.target.closest?.("dialog.study-dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (savingShareRef.current) return;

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
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
        priority: "Medium",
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
        if (isMounted) setNotes(payload.notes || []);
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
    if (!noteId || isNotesLoading || !notes.some(note => note.id === noteId)) return;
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
  const collaboration = selectedNote?.collaboration;
  const shareChanged = isNoteDialogEditing && editShare && editShare.revision !== collaboration?.revision;
  const selectedPlannerState = selectedNote
    ? plannerStates.get(selectedNote.id) || { state: "unscheduled" }
    : null;
  const selectedNoteStatus = selectedNote ? getNoteWorkflowStatus(selectedNote, selectedPlannerState) : "";
  const selectedNotePriority = selectedNote && ["Low", "Medium", "High"].includes(selectedNote.priority)
    ? selectedNote.priority
    : "Medium";
  const selectedLegacyTopics = Array.isArray(selectedNote?.leftTopics)
    ? selectedNote.leftTopics.filter(Boolean)
    : [];
  const selectedCreatedAt = formatNoteDate(selectedNote?.createdAt);
  const filteredNotes = useMemo(() => {
    const isPriorityFilter = ["Low", "Medium", "High"].includes(filter);
    const statusFiltered = filter === "All"
      ? notes
      : notes.filter((note) => isPriorityFilter
        ? (["Low", "Medium", "High"].includes(note.priority) ? note.priority : "Medium") === filter
        : getNoteWorkflowStatus(note, plannerStates.get(note.id)) === filter);
    if (!notesSearchQuery.trim()) return statusFiltered;

    return statusFiltered
      .map((note, index) => ({
        note,
        index,
        rank: rankSearchMatch(
          [
            note.topic,
            note.details,
            ["Low", "Medium", "High"].includes(note.priority) ? note.priority : "Medium",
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
  }, [filter, notes, notesSearchQuery, plannerStates]);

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
  } = getNotesBoardStatusCounts(notes, plannerStates);
  const isNotesEmpty = !isNotesLoading && notes.length === 0;

  return (
    <section className={`page-stack notes-page${isNotesEmpty ? " is-empty" : ""}`}>
      {isNotesEmpty ? (
        <p className="notes-empty-message" ref={notesListHeadingRef} tabIndex={-1}>
          No notes here yet.{" "}
          <button
            className="notes-empty-add"
            onClick={() => setIsCaptureOpen(true)}
            type="button"
          >
            Add your first note here.
          </button>
        </p>
      ) : (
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
                <option value="All">All Notes</option>
                <option value="Open">Open</option>
                <option value="Resolved">Resolved</option>
                <option value="High">High priority</option>
                <option value="Medium">Medium priority</option>
                <option value="Low">Low priority</option>
              </select>
              <div className="notes-list-utilities">
                <button
                  aria-label={`View board status for ${notes.length} ${notes.length === 1 ? "note" : "notes"}`}
                  className="notes-status-button"
                  onClick={() => setIsStatusOpen(true)}
                  title="View board status"
                  type="button"
                >
                  <strong>{notes.length}</strong>
                </button>
                <button
                  className="primary-btn notes-add-btn"
                  onClick={() => setIsCaptureOpen(true)}
                  type="button"
                >
                  <Pencil aria-hidden="true" size={13} /> Add note
                </button>
                {notes.length > 0 && (confirmClearNotes ? (
                  <div className="notes-clear-confirm-inline inline-destructive-confirm" role="group" aria-label="Confirm clearing all stored notes">
                    <span className="compact-confirm-copy">{notes.some(note => note.collaboration?.role === "owner") ? "Clear and stop sharing?" : "Clear all?"}</span>
                    <div className="compact-confirm-actions">
                      <button
                        aria-label="Confirm clearing all stored notes"
                        className="compact-confirm-btn is-confirm"
                        onClick={clearAllNotes}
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
                    aria-label="Clear all stored notes"
                    className="notes-clear-all-btn"
                    onClick={() => setConfirmClearNotes(true)}
                    title="Clear all stored notes"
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


        {isNotesLoading ? (
          <p className="empty-state">Loading stored notes...</p>
        ) : filteredNotes.length === 0 ? (
          <p className="empty-state">No stored notes match your search.</p>
        ) : (
          <div className="notes-list-grid">
            {paginatedNotes.map((note) => {
              const plannerState = plannerStates.get(note.id) || { state: "unscheduled" };
              const noteStatus = getNoteWorkflowStatus(note, plannerState);
              const notePriority = ["Low", "Medium", "High"].includes(note.priority) ? note.priority : "Medium";
              const isNoteCompleted = noteStatus === "Resolved";
              const isConfirmingDelete = pendingDeleteNoteId === note.id;
              const isPlannerMenuOpen = !isNoteCompleted && plannerMenuNoteId === note.id;
              const legacyTopics = Array.isArray(note.leftTopics) ? note.leftTopics.filter(Boolean) : [];
              const plannerActionLabel = plannerState.state === "added" ? "Added to planner" : "Add to planner";
              const hasUpcomingDates = scheduleDateOptions.some((option) => !option.isPast);

              return (
                <article
                  className={`note-card is-${noteStatus.toLowerCase()}${isConfirmingDelete ? " is-confirming-delete" : ""}${isPlannerMenuOpen ? " is-planner-menu-open" : ""}`}
                  key={note.id}
                  ref={(node) => {
                    if (node) noteCardRefs.current.set(note.id, node);
                    else noteCardRefs.current.delete(note.id);
                  }}
                >
                  <div
                    aria-controls="note-details-dialog"
                    aria-haspopup="dialog"
                    aria-label={`Open full note: ${note.topic}`}
                    className="note-card-open"
                    onClick={() => openNoteDetails(note.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openNoteDetails(note.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                  >
                  <div className="note-card-top">
                    <div className="note-card-heading">
                      <div className="note-card-chips">
                        <span className={`note-priority ${notePriority.toLowerCase()}`}>{notePriority}</span>
                        <span className={`note-status is-${noteStatus.toLowerCase()}`}>{noteStatus}</span>
                      </div>
                      <h4>{note.topic}</h4>
                    </div>
                    {plannerState.state !== "unscheduled" ? (
                      <span className={`planned-chip${plannerState.state === "completed" ? " is-completed" : ""}`}>
                        {plannerState.state === "completed" ? "Completed" : "Added to planner"}
                      </span>
                    ) : null}
                  </div>

                  <p className={`note-card-details${note.details ? "" : " is-empty"}`}>
                    {note.details || "No extra details added."}
                  </p>

                  {legacyTopics.length > 0 ? (
                    <div className="note-legacy-topics" aria-label="Previously saved topics">
                      <span>Saved topics</span>
                      <div>{legacyTopics.map((item) => <span key={`${note.id}-${item}`}>{item}</span>)}</div>
                    </div>
                  ) : null}
                  </div>

                  <div className="note-card-actions">
                    {isConfirmingDelete ? (
                      <div
                        aria-label={`Confirm deleting ${note.topic}`}
                        className="note-delete-confirm"
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.preventDefault();
                            cancelDeleteNote(note.id);
                          }
                        }}
                        role="group"
                      >
                        <span className="note-delete-confirm-copy">{note.collaboration?.role === "owner" ? "Delete and stop sharing?" : "Delete this note?"}</span>
                        <div className="compact-confirm-actions">
                          <button
                            aria-label={`Confirm deleting ${note.topic}`}
                            autoFocus
                            className="compact-confirm-btn is-confirm"
                            onClick={() => deleteNote(note.id)}
                            title="Confirm delete"
                            type="button"
                          >
                            <Check aria-hidden="true" size={13} />
                          </button>
                          <button
                            aria-label={`Cancel deleting ${note.topic}`}
                            className="compact-confirm-btn is-cancel"
                            onClick={() => cancelDeleteNote(note.id)}
                            title="Cancel"
                            type="button"
                          >
                            <X aria-hidden="true" size={13} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {!isNoteCompleted ? (
                          <button
                            aria-controls={`note-planner-dates-${note.id}`}
                            aria-expanded={isPlannerMenuOpen}
                            className={`note-action-btn note-plan-action is-${plannerState.state}`}
                            onClick={() => {
                              if (!canManageSchedule) {
                                requestParentPlannerAccess();
                              } else {
                                setPlannerMenuNoteId((current) => current === note.id ? null : note.id);
                              }
                            }}
                            type="button"
                          >
                            <CalendarDays aria-hidden="true" size={13} />
                            <span>{plannerActionLabel}</span>
                          </button>
                        ) : null}
                        <button
                          aria-label={isNoteCompleted ? `Reopen ${note.topic}` : `Mark ${note.topic} as completed`}
                          className={`note-complete-icon-btn${isNoteCompleted ? " is-completed" : ""}`}
                          onClick={() => isNoteCompleted ? reopenNote(note, plannerState) : completeNote(note, plannerState)}
                          title={isNoteCompleted ? "Reopen note" : "Mark as completed"}
                          type="button"
                        >
                          {isNoteCompleted ? <Redo2 aria-hidden="true" size={13} /> : <Check aria-hidden="true" size={13} />}
                        </button>
                        <button
                          aria-label={`Delete ${note.topic}`}
                          className="note-delete-icon-btn"
                          onClick={() => {
                            setPlannerMenuNoteId(null);
                            setPendingDeleteNoteId(note.id);
                          }}
                          ref={(node) => {
                            if (node) deleteTriggerRefs.current.set(note.id, node);
                            else deleteTriggerRefs.current.delete(note.id);
                          }}
                          title="Delete note"
                          type="button"
                        >
                          <Trash2 aria-hidden="true" size={13} />
                        </button>

                        {isPlannerMenuOpen ? (
                          <div
                            aria-label="Choose a schedule date"
                            className="planner-date-menu"
                            id={`note-planner-dates-${note.id}`}
                            role="group"
                          >
                            <div className="planner-date-menu-header">
                              <CalendarDays aria-hidden="true" size={13} />
                              <div>
                                <strong>Choose date</strong>
                              </div>
                            </div>

                            {scheduleDateOptions.length === 0 ? (
                              <p className="planner-date-empty">
                                Create a schedule first.
                              </p>
                            ) : (
                              <>
                                <div className="planner-date-options">
                                  {scheduleDateOptions.map((option) => {
                                    const isCurrentDate = plannerState.dateKey === option.dateKey;
                                    return (
                                      <button
                                        aria-current={isCurrentDate ? "date" : undefined}
                                        className={`planner-date-option${isCurrentDate ? " is-current" : ""}${option.isPast ? " is-past" : ""}`}
                                        disabled={option.isPast}
                                        key={option.dateKey}
                                        onClick={() => planNoteForDate(note, option.dateKey)}
                                        type="button"
                                      >
                                        <span>
                                          <strong>{option.label}</strong>
                                          <small>{option.taskCount} {option.taskCount === 1 ? "task" : "tasks"}</small>
                                        </span>
                                        {isCurrentDate ? <em>Current</em> : option.isPast ? <em>Past</em> : null}
                                      </button>
                                    );
                                  })}
                                </div>
                                {!hasUpcomingDates ? (
                                  <p className="planner-date-empty is-compact">
                                    Create a new schedule.
                                  </p>
                                ) : null}
                              </>
                            )}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </article>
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
      </section>
      )}

      {selectedNote && typeof document !== "undefined" && createPortal(
        <div
          className="note-details-overlay note-opened-overlay"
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
            disabled={isNoteDialogEditing || noteDialogDeletePending}
            id="note-details-dialog"
            onDismiss={closeNoteDetails}
            role="dialog"
          >
            <header className="note-details-header">
              <div className="note-details-chips">
                <span className={`note-priority ${(isNoteDialogEditing ? editNotePriority : selectedNotePriority).toLowerCase()}`}>
                  {isNoteDialogEditing ? editNotePriority : selectedNotePriority}
                </span>
                <span className={`note-status is-${selectedNoteStatus.toLowerCase()}`}>
                  {selectedNoteStatus}
                </span>
                {selectedCreatedAt ? (
                  <time dateTime={selectedNote.createdAt}>Saved {selectedCreatedAt}</time>
                ) : null}
              </div>
              <button
                aria-label="Close note details"
                className="note-details-close"
                disabled={savingShare}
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
                <h3 id="note-details-content-title">{isNoteDialogEditing ? "Edit note" : "Details"}</h3>
                {!isNoteDialogEditing ? (
                  <button
                    aria-label={copiedNoteId === selectedNote.id ? "Note details copied" : "Copy note details"}
                    className={`note-dialog-button is-copy${copiedNoteId === selectedNote.id ? " is-copied" : ""}`}
                    onClick={() => copyNoteDetails(selectedNote)}
                    title="Copy note details"
                    type="button"
                  >
                    <Copy aria-hidden="true" size={17} />
                  </button>
                ) : null}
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
                      disabled={savingShare}
                      maxLength={editShare ? 180 : undefined}
                      required={!!editShare}
                      onChange={(event) => setEditNoteTopic(event.target.value)}
                      placeholder={curriculumExamples.noteTopicPlaceholder}
                      ref={noteEditTopicRef}
                      type="text"
                      value={editNoteTopic}
                    />
                  </label>

                  <label className="note-details-edit-field">
                    <span>Details</span>
                    <textarea
                      disabled={savingShare}
                      maxLength={editShare ? 30000 : undefined}
                      required={!!editShare}
                      onChange={(event) => setEditNoteDetails(event.target.value)}
                      placeholder="Write what confused you, where to revise, or what to ask later"
                      rows="7"
                      value={editNoteDetails}
                    />
                  </label>

                  <label className="note-details-edit-field is-priority">
                    <span>Priority</span>
                    <select
                      disabled={savingShare}
                      onChange={(event) => setEditNotePriority(event.target.value)}
                      value={editNotePriority}
                    >
                      <option>Low</option>
                      <option>Medium</option>
                      <option>High</option>
                    </select>
                  </label>

                  <p className="note-details-edit-help" id="note-edit-help">
                    {editShare ? "Priority, status and planner details are private to you." : "Status and planner details stay unchanged."}
                  </p>
                  {shareError && !shareChanged && <p className="note-share-error" role="alert">{shareError}</p>}
                </form>
              ) : (
                <p className={selectedNote.details ? "" : "is-empty"} id="note-details-description">
                  <NoteFormattedText
                    richText={selectedNote.detailsRich}
                    text={selectedNote.details || "No extra details added."}
                  />
                </p>
              )}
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
                    disabled={savingShare}
                    onClick={cancelEditingNote}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className="note-dialog-button is-save"
                    disabled={editShare ? !!shareChanged || savingShare || !editNoteTopic.trim() || !editNoteDetails.trim()
                      : !editNoteTopic.trim() && !editNoteDetails.trim()}
                    form="note-details-edit-form"
                    type="submit"
                  >
                    <Check aria-hidden="true" size={14} />
                    {savingShare ? "Saving…" : "Save changes"}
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
                      onClick={() => deleteNote(selectedNote.id)}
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
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsCaptureOpen(false);
          }}
          role="presentation"
        >
          <form
            aria-labelledby="note-capture-title"
            aria-modal="true"
            className="note-details-dialog notes-form-card notes-modal-card"
            onSubmit={addNote}
            ref={noteUtilityDialogRef}
            role="dialog"
          >
            <div className="notes-dialog-header">
              <div>
                <h3 id="note-capture-title">Add a study note</h3>
              </div>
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

            <div className="field-stack">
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

            <div className="notes-form-row">
              <label className="field-stack notes-priority-field">
                Priority
                <select
                  onChange={(event) => setPriority(event.target.value)}
                  value={priority}
                >
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                </select>
              </label>
              <NoteFormattingToolbar editorRef={noteCaptureDetailsRef} />
              <button className="primary-btn notes-capture-save" type="submit">Save</button>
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


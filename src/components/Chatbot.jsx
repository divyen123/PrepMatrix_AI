import StudyShare, { ShareForm, StudyDialog } from "./StudyShare";
import { chatItem } from "../utils/studyContent";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { getPlannerMetrics } from "../utils/plannerMetrics";
import {
  buildFallbackReply,
  resolveLocalAssistantCommand,
} from "../utils/assistantCommands";
import {
  buildChatMaterialSuggestions,
  normalizeChatMaterialSuggestions,
} from "../utils/chatMaterialSuggestions";
import {
  filterChatSessionsByTitle,
  sortChatSessionsPinnedFirst,
} from "../utils/chatHistorySearch";
import {
  getChatAutoSendMessage,
  getChatMessageAcceptance,
} from "../utils/chatMessageBridge";
import { getChatExperienceCopy, getNewChatPrompt } from "../utils/chatExperience";
import { normalizeChatAssistantContext } from "../utils/chatAssistantContext";
import { formatChatSubjectOutline, isChatSubjectOutlineRequest, normalizeChatSubjectOutline } from "../utils/chatSubjectOutline";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import { liveModelsFor } from "../utils/liveModels/match";
import { normalizeStudyVisual, studyVisualLines } from "../utils/studyVisual";
import { readStoredWakeMode } from "../utils/voicePreferences";
import api, { AI_SETTINGS_CHANGED_EVENT } from "../utils/apiClient";
import {
  CHAT_ATTACHMENT_ACCEPT,
  DEFAULT_ATTACHMENT_PROMPT,
  MAX_CHAT_ATTACHMENTS,
  chatAttachmentMetadata,
  formatChatFileSize,
  getChatDroppedFiles,
  hasChatFileDrag,
  prepareChatAttachment,
  validateChatAttachmentSelection,
} from "../utils/chatAttachments";
import { ChatStudyPet } from "./StudyPet";
import {
  AI_FEATURES,
  createAiIdempotencyKey,
  getAiRequestErrorMessage,
  useAiQuota,
} from "../utils/aiQuota";
import ChatMessageText from "./ChatMessageText";
import ChatSubjectOutlineCard from "./ChatSubjectOutlineCard";
import ThoughtLine from "./ThoughtLine";
import VoicePill from "./VoicePill";
import {
  MessageSquare,
  GitBranch,
  CornerLeftUp,
  Plus,
  Trash2,
  Edit2,
  Share2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Check,
  Loader2,
  Send,
  Copy,
  Paperclip,
  FileText,
  UploadCloud,
  Image as ImageIcon,
  Search,
  Ellipsis,
  Pin,
  PinOff,
} from "lucide-react";

const StudyVisual = lazy(() => import("./visuals/StudyVisual"));

function ChatMaterialSuggestions({
  academicLevel,
  academicTrack,
  materials,
  onOpenMaterials,
  onSaveBookmark,
  savedMaterialLinks,
}) {
  const suggestions = normalizeChatMaterialSuggestions(materials);

  if (!suggestions.length) return null;

  return (
    <section aria-label="Suggested study materials" className="chat-material-suggestions">
      <div className="chat-material-suggestions-heading">
        <strong>Suggested materials</strong>
        <span>{suggestions.length} options</span>
      </div>
      <div className="chat-material-suggestion-list">
        {suggestions.map((material) => {
          const saved = savedMaterialLinks.has(material.href);

          return (
            <article className="chat-material-suggestion-card" key={material.href}>
              <span className="chat-material-provider">{material.provider}</span>
              <strong>{material.title}</strong>
              {material.description ? <p>{material.description}</p> : null}
              <div className="chat-material-actions">
                <a
                  aria-label={`Open ${material.title} in a new tab`}
                  href={material.href}
                  rel="noreferrer"
                  target="_blank"
                >
                  Open
                </a>
                <button
                  aria-label={saved ? `${material.title} is saved` : `Save ${material.title} to library`}
                  disabled={saved}
                  onClick={() =>
                    onSaveBookmark?.({
                      academicLevel: material.academicLevel || academicLevel,
                      academicTrack: material.academicTrack || academicTrack,
                      description: material.description,
                      href: material.href,
                      provider: material.provider,
                      subject: material.subject,
                      title: material.title,
                    })
                  }
                  type="button"
                >
                  {saved ? "Saved" : "Save to library"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <button
        className="chat-material-page-btn"
        onClick={onOpenMaterials}
        type="button"
      >
        Go to Materials page
      </button>
    </section>
  );
}

const CHAT_FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=\"hidden\"])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex=\"-1\"])",
].join(", ");

const CHAT_PORTAL_EXIT_DURATION_MS = 340;

function getChatFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(CHAT_FOCUSABLE_SELECTOR)).filter(
    (element) => !element.closest('[aria-hidden="true"]') && !element.hasAttribute("hidden"),
  );
}

function ChatHistoryShare({ sessionId, close, onView }) {
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api.getChatSession(sessionId, { signal: controller.signal }).then(({ session }) => {
      if (controller.signal.aborted) return;
      const content = chatItem(session.title, session.messages || []);
      if (content.sections.length) setItem(content);
      else setError("This chat has no messages to share.");
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load this chat. Please try again.");
    });
    return () => controller.abort();
  }, [sessionId]);

  if (item) return <ShareForm item={item} close={close} onView={onView} />;
  return (
    <StudyDialog title="Share chat" close={close}>
      {error ? <p role="alert">{error}</p> : <p role="status">Loading conversation…</p>}
    </StudyDialog>
  );
}

function Chatbot({
  academicProfile = {},
  academicProfileDataId = "",
  academicLevel = "College",
  academicTrack = "General",
  availableRoutes,
  schedule = [],
  completed = [],
  materialBookmarks = [],
  onOpenCodeMatrix,
  onSaveBookmark,
  onAddSubjectOutline,
  setDarkMode,
  subjects = [],
  onReset,
  childMode = false,
}) {
  const navigate = useNavigate();
  const { hasInsufficientCredits } = useAiQuota();
  const chatExperience = getChatExperienceCopy(childMode);
  const acceptsSubjectOutlines = typeof onAddSubjectOutline === "function" && !childMode;
  const [newChatPrompt, setNewChatPrompt] = useState(() => getNewChatPrompt(subjects));
  const shuffleNewChatPrompt = useCallback(() => {
    setNewChatPrompt((current) => getNewChatPrompt(subjects, Math.random, current));
  }, [subjects]);
  const scrollRef = useRef(null);
  const lastMessageRef = useRef(null);
  const previousLoadingRef = useRef(false);
  const chatRecognitionRef = useRef(null);
  const voicePillRef = useRef(null);
  const discardChatVoiceRef = useRef(false);
  const fileInputRef = useRef(null);
  const resumeWakeAfterChatMicRef = useRef(false);
  const mountedRef = useRef(true);
  const viewEpochRef = useRef(0);
  const chatRequestSeqRef = useRef(0);
  const attachmentPrepSeqRef = useRef(0);
  const attachmentDragDepthRef = useRef(0);
  const sessionLoadSeqRef = useRef(0);
  const sessionsFetchSeqRef = useRef(0);
  const historySearchSeqRef = useRef(0);
  const isSendingRef = useRef(false);
  const sessionContextMenuRef = useRef(null);
  const sessionMenuTriggerRef = useRef(null);
  const deleteSessionCancelRef = useRef(null);
  const chatDialogRef = useRef(null);
  const chatInputRef = useRef(null);
  const previouslyFocusedChatRef = useRef(null);
  const chatWasOpenRef = useRef(false);
  const chatCloseTimerRef = useRef(null);

  const metrics = useMemo(
    () => getPlannerMetrics(schedule, completed),
    [schedule, completed]
  );
  const savedMaterialLinks = useMemo(
    () => new Set(materialBookmarks.map((bookmark) => bookmark.href)),
    [materialBookmarks]
  );

  const plannerContext = useMemo(
    () => ({
      academicLevel,
      academicTrack,
      degree: academicProfile.degree || "",
      department: academicProfile.department || "",
      totalTasks: metrics.totalTasks,
      completedTasks: metrics.completedTasks,
      remainingTasks: metrics.remainingTasks,
      completionRate: metrics.completionRate,
      weakSubject: metrics.weakSubject,
      firstPendingTask: metrics.firstPendingTask,
      todayTasks: metrics.todayTasks.map((task) => task.task),
      subjectNames: subjects.filter((subject) => typeof subject?.name === "string")
        .slice(0, 100).map((subject) => subject.name.slice(0, 160)),
      subjectBreakdown: Object.entries(metrics.subjectStats).map(
        ([subject, values]) =>
          `${subject}: ${values.done}/${values.total} complete, ${values.pending} pending`
      ),
    }),
    [academicLevel, academicProfile.degree, academicProfile.department, academicTrack, metrics, subjects]
  );

  const [open, setOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [input, setInput] = useState("");
  const [pendingAutoSendMessage, setPendingAutoSendMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [generatingResponse, setGeneratingResponse] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [clearingSessions, setClearingSessions] = useState(false);
  const [showClearHistoryConfirm, setShowClearHistoryConfirm] = useState(false);
  const [isVoiceRecording, setIsVoiceRecording] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [preparingAttachments, setPreparingAttachments] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [assistantContext, setAssistantContext] = useState(null);
  
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [activeSessionTitle, setActiveSessionTitle] = useState("New Chat");
  const [branchOf, setBranchOf] = useState(null);
  const parentChat = branchOf && sessions.find(item => item._id === branchOf.sessionId);
  const childChats = useMemo(() => activeSessionId
    ? sessions.filter(item => item.branchOf?.sessionId === activeSessionId)
    : [], [activeSessionId, sessions]);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [historySearch, setHistorySearch] = useState("");
  const [historySearchResponse, setHistorySearchResponse] = useState({
    query: "",
    sessions: [],
  });
  const [historySearchLoading, setHistorySearchLoading] = useState(false);
  const [historySearchError, setHistorySearchError] = useState("");
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [deletingSessionId, setDeletingSessionId] = useState(null);
  const [deletingSessionBusyId, setDeletingSessionBusyId] = useState(null);
  const [pinningSessionId, setPinningSessionId] = useState(null);
  const [sessionContextMenu, setSessionContextMenu] = useState(null);
  const [shareSessionId, setShareSessionId] = useState(null);
  const sessionMenuHeight = childMode ? 132 : 172;
  const [renameTitle, setRenameTitle] = useState("");

  const [assistantStatus, setAssistantStatus] = useState({
    available: false,
    model: "",
    message: "",
  });
  const [messages, setMessages] = useState(() => (
    childMode
      ? [{ id: "intro", role: "assistant", text: getChatExperienceCopy(true).intro }]
      : []
  ));
  const isNewChat = !childMode && !activeSessionId && messages.length === 0 && !loading;

  const clearChatCloseTimer = useCallback(() => {
    if (chatCloseTimerRef.current !== null) {
      window.clearTimeout(chatCloseTimerRef.current);
      chatCloseTimerRef.current = null;
    }
  }, []);

  const openChat = useCallback(() => {
    clearChatCloseTimer();
    setIsClosing(false);
    setOpen(true);
  }, [clearChatCloseTimer]);

  const closeChat = useCallback(() => {
    if (!open || isClosing) return;

    setOpen(false);
    setShareSessionId(null);
    const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReducedMotion) {
      setIsClosing(false);
      return;
    }

    setIsClosing(true);
    clearChatCloseTimer();
    chatCloseTimerRef.current = window.setTimeout(() => {
      chatCloseTimerRef.current = null;
      setIsClosing(false);
    }, CHAT_PORTAL_EXIT_DURATION_MS);
  }, [clearChatCloseTimer, isClosing, open]);

  useEffect(() => clearChatCloseTimer, [clearChatCloseTimer]);

  useEffect(() => {
    const justOpened = open && !chatWasOpenRef.current;
    chatWasOpenRef.current = open;
    if (justOpened && !childMode) shuffleNewChatPrompt();
  }, [childMode, open, shuffleNewChatPrompt]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      viewEpochRef.current += 1;
      chatRequestSeqRef.current += 1;
      attachmentPrepSeqRef.current += 1;
      sessionLoadSeqRef.current += 1;
      sessionsFetchSeqRef.current += 1;
      historySearchSeqRef.current += 1;
      isSendingRef.current = false;
    };
  }, []);

  const handleCopyMessage = useCallback(async (text = "") => {
    const copyText = text.trim();
    if (!copyText) return;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(copyText);
        return;
      }

      const textarea = document.createElement("textarea");
      textarea.value = copyText;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      const copyHost = chatDialogRef.current || document.body;
      copyHost.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      copyHost.removeChild(textarea);
    } catch (error) {
      console.error("Failed to copy chat message:", error);
    }
  }, []);

  // Load session list from backend
  const fetchSessions = useCallback(async () => {
    const requestId = ++sessionsFetchSeqRef.current;
    const isCurrentRequest = () => mountedRef.current
      && sessionsFetchSeqRef.current === requestId;
    setSessionsLoading(true);
    try {
      const data = await api.getChatSessions();
      if (!isCurrentRequest()) return;
      const loadedSessions = sortChatSessionsPinnedFirst(data.sessions || []);
      setSessions(loadedSessions);
      // On mobile, if sessions came back empty, retry once after a short delay
      // (handles delayed cookie transmission on cold requests)
      if (loadedSessions.length === 0 && window.innerWidth <= 768) {
        setTimeout(async () => {
          try {
            const retry = await api.getChatSessions();
            if (isCurrentRequest() && retry.sessions?.length > 0) {
              setSessions(sortChatSessionsPinnedFirst(retry.sessions));
            }
          } catch {
            // Silent retry failure
          }
        }, 1500);
      }
    } catch (err) {
      if (!isCurrentRequest()) return;
      console.error("Failed to load chat history:", err);
    } finally {
      if (isCurrentRequest()) setSessionsLoading(false);
    }
  }, []);

  const historySearchQuery = useMemo(
    () => historySearch.trim().replace(/\s+/g, " ").slice(0, 120),
    [historySearch]
  );
  const titleHistoryMatches = useMemo(
    () => filterChatSessionsByTitle(sessions, historySearchQuery),
    [historySearchQuery, sessions]
  );
  const visibleSessions = useMemo(() => {
    if (!historySearchQuery) return sessions;
    if (historySearchResponse.query === historySearchQuery) {
      return historySearchResponse.sessions;
    }
    return titleHistoryMatches;
  }, [historySearchQuery, historySearchResponse, sessions, titleHistoryMatches]);

  const fetchHistorySearch = useCallback(async (query) => {
    const normalizedQuery = typeof query === "string"
      ? query.trim().replace(/\s+/g, " ").slice(0, 120)
      : "";
    const requestId = ++historySearchSeqRef.current;

    if (!normalizedQuery) {
      setHistorySearchLoading(false);
      setHistorySearchError("");
      return;
    }

    const isCurrentRequest = () => mountedRef.current
      && historySearchSeqRef.current === requestId;
    setHistorySearchLoading(true);
    setHistorySearchError("");
    try {
      const data = await api.getChatSessions(normalizedQuery);
      if (!isCurrentRequest()) return;
      setHistorySearchResponse({
        query: normalizedQuery,
        sessions: sortChatSessionsPinnedFirst(data.sessions || []),
      });
    } catch (err) {
      if (!isCurrentRequest()) return;
      console.error("Failed to search chat history:", err);
      setHistorySearchResponse({ query: "", sessions: [] });
      setHistorySearchError("Message search is unavailable. Showing title matches.");
    } finally {
      if (isCurrentRequest()) setHistorySearchLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      if (!chatRecognitionRef.current) {
        setIsVoiceRecording(false);
      }
      fetchSessions();
      // Set responsive history state default based on screen size
      setHistoryOpen(window.innerWidth > 768);
    }
  }, [open, fetchSessions]);

  useEffect(() => {
    historySearchSeqRef.current += 1;
    setHistorySearchLoading(Boolean(open && historySearchQuery));
    setHistorySearchError("");

    if (!open || !historySearchQuery) return undefined;

    const timeoutId = window.setTimeout(() => {
      void fetchHistorySearch(historySearchQuery);
    }, 250);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [fetchHistorySearch, historySearchQuery, open]);

  useEffect(() => {
    if (!open) return undefined;

    previouslyFocusedChatRef.current = document.activeElement;
    const releaseScrollLock = acquireDocumentScrollLock();
    document.body.classList.add("chat-open");
    const focusFrame = window.requestAnimationFrame(() => {
      chatDialogRef.current?.focus({ preventScroll: true });
    });

    const keepFocusInsideChat = (event) => {
      const dialog = chatDialogRef.current;
      const menu = sessionContextMenuRef.current;
      if (!dialog || dialog.contains(event.target) || menu?.contains(event.target)
        || event.target.closest?.("dialog.study-dialog[open]")) return;
      dialog.focus({ preventScroll: true });
    };

    document.addEventListener("focusin", keepFocusInsideChat, true);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("focusin", keepFocusInsideChat, true);
      document.body.classList.remove("chat-open");
      releaseScrollLock();

      const previousElement = previouslyFocusedChatRef.current;
      previouslyFocusedChatRef.current = null;
      window.requestAnimationFrame(() => {
        if (previousElement?.isConnected) previousElement.focus?.({ preventScroll: true });
      });
    };
  }, [open]);

  const handleChatDialogKeyDown = useCallback((event) => {
    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      closeChat();
      return;
    }

    if (event.key !== "Tab") return;
    const dialog = chatDialogRef.current;
    const focusable = getChatFocusableElements(dialog);
    if (!focusable.length) {
      event.preventDefault();
      dialog?.focus({ preventScroll: true });
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!dialog?.contains(document.activeElement)) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    } else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  }, [closeChat]);

  const handleExecuteCode = useCallback((launch) => {
    if (typeof onOpenCodeMatrix !== "function") return;
    setOpen(false);
    onOpenCodeMatrix(launch);
  }, [onOpenCodeMatrix]);

  const closeSessionContextMenu = useCallback((restoreFocus = false) => {
    const trigger = sessionMenuTriggerRef.current;
    setSessionContextMenu(null);
    sessionMenuTriggerRef.current = null;
    if (restoreFocus && trigger) {
      window.requestAnimationFrame(() => trigger.focus({ preventScroll: true }));
    }
  }, []);

  useEffect(() => {
    if (!sessionContextMenu) return undefined;

    const handlePointerDown = (event) => {
      if (
        sessionContextMenuRef.current?.contains(event.target)
        || sessionMenuTriggerRef.current?.contains(event.target)
      ) return;
      closeSessionContextMenu();
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSessionContextMenu(true);
      }
    };
    const handleViewportChange = () => closeSessionContextMenu();
    const focusFrame = window.requestAnimationFrame(() => {
      sessionContextMenuRef.current?.querySelector("button")?.focus({ preventScroll: true });
    });

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [closeSessionContextMenu, sessionContextMenu]);

  useEffect(() => {
    if (!deletingSessionId) return undefined;
    const focusFrame = window.requestAnimationFrame(() => {
      deleteSessionCancelRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(focusFrame);
  }, [deletingSessionId]);


  const invalidateViewWork = useCallback(() => {
    viewEpochRef.current += 1;
    chatRequestSeqRef.current += 1;
    attachmentPrepSeqRef.current += 1;
    sessionLoadSeqRef.current += 1;
    isSendingRef.current = false;
    setPreparingAttachments(false);
    setGeneratingResponse(false);
  }, []);

  // Loading and branching share the same race guard when the user switches chats.
  const handleSelectSession = useCallback(async (sessionId, branchMessageId = null) => {
    invalidateViewWork();
    const loadEpoch = viewEpochRef.current;
    const loadId = ++sessionLoadSeqRef.current;
    const isCurrentLoad = () => mountedRef.current
      && viewEpochRef.current === loadEpoch
      && sessionLoadSeqRef.current === loadId;
    setAttachmentError("");
    setLoading(true);
    try {
      const data = branchMessageId
        ? await api.branchChatSession(sessionId, branchMessageId, { academicProfileId: academicProfileDataId })
        : await api.getChatSession(sessionId);
      if (branchMessageId && mountedRef.current) void fetchSessions();
      if (!isCurrentLoad()) return;
      const session = data.session;
      if (session) {
        if (!branchMessageId) setAttachments([]);
        setBranchOf(session.branchOf || null);
        setActiveSessionId(session._id);
        setActiveSessionTitle(session.title);
        setMessages((session.messages || []).map(item => ({ ...item, saved: true })));
        setAssistantContext(normalizeChatAssistantContext(session.assistantContext));
        if (branchMessageId) {
          setHistorySearch("");
          window.requestAnimationFrame(() => chatInputRef.current?.focus({ preventScroll: true }));
        }
        if (window.innerWidth <= 768) {
          setHistoryOpen(false);
        }
      }
    } catch (err) {
      if (!isCurrentLoad()) return;
      setAttachmentError(branchMessageId
        ? "Could not create the branch. Your current conversation is unchanged."
        : "Could not open this conversation. Try refreshing your history.");
      console.error("Failed to load session details:", err);
    } finally {
      if (isCurrentLoad()) setLoading(false);
    }
  }, [academicProfileDataId, fetchSessions, invalidateViewWork]);

  // Clear states to start a new chat
  const handleNewChat = useCallback((nextContext = null) => {
    invalidateViewWork();
    setSessionContextMenu(null);
    setPendingAutoSendMessage("");
    setLoading(false);
    setAttachments([]);
    setAttachmentError("");
    setAssistantContext(normalizeChatAssistantContext(nextContext));
    setBranchOf(null);
    setActiveSessionId(null);
    setActiveSessionTitle("New Chat");
    if (!childMode) shuffleNewChatPrompt();
    setMessages(childMode
      ? [{ id: "intro", role: "assistant", text: chatExperience.intro }]
      : []);
    if (window.innerWidth <= 768) {
      setHistoryOpen(false);
    }
  }, [chatExperience.intro, childMode, invalidateViewWork, shuffleNewChatPrompt]);

  useEffect(() => {
    if (!open) return undefined;

    const handleChatKeyboardShortcut = (event) => {
      if (
        event.altKey
        && !event.ctrlKey
        && !event.metaKey
        && !event.shiftKey
        && event.key.toLowerCase() === "n"
      ) {
        event.preventDefault();
        handleNewChat();
        window.requestAnimationFrame(() => chatInputRef.current?.focus({ preventScroll: true }));
      }
    };

    document.addEventListener("keydown", handleChatKeyboardShortcut, true);
    return () => document.removeEventListener("keydown", handleChatKeyboardShortcut, true);
  }, [handleNewChat, open]);

  useEffect(() => {
    const handleOpenChat = (event) => {
      const requestedMessage = typeof event.detail?.message === "string" ? event.detail.message : "";
      openChat();
      const nextContext = normalizeChatAssistantContext(event.detail?.context);
      if (event.detail?.createNewChat || nextContext) {
        handleNewChat(nextContext);
      }
      if (requestedMessage) {
        setInput(requestedMessage);
      }
      setPendingAutoSendMessage(getChatAutoSendMessage(event.detail));
    };
    window.addEventListener("openPrepMatrixAIChat", handleOpenChat);
    return () => window.removeEventListener("openPrepMatrixAIChat", handleOpenChat);
  }, [handleNewChat, openChat]);

  const openSessionActionsMenu = useCallback((session, left, top, trigger = null) => {
    sessionMenuTriggerRef.current = trigger;
    setEditingSessionId(null);
    setDeletingSessionId(null);
    setSessionContextMenu({
      left,
      pinned: session.pinned === true,
      sessionId: session._id,
      title: session.title || "Untitled chat",
      top,
    });
  }, []);

  const handleOpenSessionContextMenu = useCallback((event, session) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 164;
    const viewportPadding = 8;
    const left = Math.max(
      viewportPadding,
      Math.min(event.clientX, window.innerWidth - menuWidth - viewportPadding),
    );
    const top = Math.max(
      viewportPadding,
      Math.min(event.clientY, window.innerHeight - sessionMenuHeight - viewportPadding),
    );

    openSessionActionsMenu(session, left, top);
  }, [openSessionActionsMenu, sessionMenuHeight]);

  const handleToggleSessionActionsMenu = useCallback((event, session) => {
    event.preventDefault();
    event.stopPropagation();

    if (sessionContextMenu?.sessionId === session._id) {
      closeSessionContextMenu(true);
      return;
    }

    const menuWidth = 164;
    const menuGap = 6;
    const viewportPadding = 8;
    const triggerRect = event.currentTarget.getBoundingClientRect();
    const left = Math.max(
      viewportPadding,
      Math.min(triggerRect.right - menuWidth, window.innerWidth - menuWidth - viewportPadding),
    );
    const belowTop = triggerRect.bottom + menuGap;
    const top = belowTop + sessionMenuHeight <= window.innerHeight - viewportPadding
      ? belowTop
      : Math.max(viewportPadding, triggerRect.top - sessionMenuHeight - menuGap);

    openSessionActionsMenu(session, left, top, event.currentTarget);
  }, [closeSessionContextMenu, openSessionActionsMenu, sessionContextMenu, sessionMenuHeight]);

  const handleSessionMenuKeyDown = useCallback((event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeSessionContextMenu(true);
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      closeSessionContextMenu(true);
      return;
    }

    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const menuItems = Array.from(
      event.currentTarget.querySelectorAll('[role="menuitem"]:not(:disabled)'),
    );
    if (!menuItems.length) return;
    const activeIndex = menuItems.indexOf(document.activeElement);
    let nextIndex = activeIndex;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = menuItems.length - 1;
    if (event.key === "ArrowDown") nextIndex = (activeIndex + 1) % menuItems.length;
    if (event.key === "ArrowUp") {
      nextIndex = (activeIndex - 1 + menuItems.length) % menuItems.length;
    }
    event.preventDefault();
    menuItems[nextIndex]?.focus({ preventScroll: true });
  }, [closeSessionContextMenu]);

  const restoreSessionActionFocus = useCallback((sessionId) => {
    if (!sessionId) return;
    window.requestAnimationFrame(() => {
      const trigger = Array.from(document.querySelectorAll(".session-more-actions-btn"))
        .find((button) => button.dataset.sessionId === String(sessionId));
      trigger?.focus({ preventScroll: true });
    });
  }, []);

  const handleToggleSessionPin = useCallback(async () => {
    if (!sessionContextMenu || pinningSessionId) return;

    const { pinned, sessionId } = sessionContextMenu;
    const nextPinned = !pinned;
    const updatePinnedSession = (current) => sortChatSessionsPinnedFirst(
      current.map((session) => session._id === sessionId
        ? { ...session, pinned: nextPinned }
        : session),
    );

    setPinningSessionId(sessionId);
    try {
      await api.setChatSessionPinned(sessionId, nextPinned);
      setSessions(updatePinnedSession);
      setHistorySearchResponse((current) => ({
        ...current,
        sessions: updatePinnedSession(current.sessions),
      }));
      closeSessionContextMenu(true);
    } catch (err) {
      console.error("Failed to update pinned chat:", err);
    } finally {
      setPinningSessionId(null);
    }
  }, [closeSessionContextMenu, pinningSessionId, sessionContextMenu]);

  // Delete a session
  const handleDeleteSession = useCallback(async (e, sessionId) => {
    e.stopPropagation();
    if (deletingSessionBusyId) return;
    setDeletingSessionBusyId(sessionId);
    try {
      await api.deleteChatSession(sessionId);
      setSessions((current) => current.filter((s) => s._id !== sessionId));
      setHistorySearchResponse((current) => ({
        ...current,
        sessions: current.sessions.filter((session) => session._id !== sessionId),
      }));
      if (activeSessionId === sessionId) {
        handleNewChat();
      }
      setDeletingSessionId(null);
    } catch (err) {
      console.error("Failed to delete session:", err);
    } finally {
      setDeletingSessionBusyId(null);
    }
  }, [activeSessionId, deletingSessionBusyId, handleNewChat]);

  const handleClearAllChats = useCallback(async () => {
    if (sessions.length === 0 || clearingSessions) return;

    setClearingSessions(true);
    try {
      await api.clearChatSessions();
      setSessions([]);
      setHistorySearchResponse({ query: "", sessions: [] });
      setHistorySearch("");
      handleNewChat();
      setShowClearHistoryConfirm(false);
    } catch (err) {
      console.error("Failed to clear chat history:", err);
    } finally {
      setClearingSessions(false);
    }
  }, [clearingSessions, handleNewChat, sessions.length]);

  // Edit titles
  const handleStartRename = useCallback((e, session) => {
    e.stopPropagation();
    setEditingSessionId(session._id);
    setRenameTitle(session.title);
  }, []);

  const handleEditSessionFromMenu = useCallback((event) => {
    if (!sessionContextMenu) return;
    const session = {
      _id: sessionContextMenu.sessionId,
      title: sessionContextMenu.title,
    };
    closeSessionContextMenu();
    handleStartRename(event, session);
  }, [closeSessionContextMenu, handleStartRename, sessionContextMenu]);

  const handleRequestSessionDeleteFromMenu = useCallback((event) => {
    event.stopPropagation();
    if (!sessionContextMenu) return;
    const { sessionId } = sessionContextMenu;
    closeSessionContextMenu();
    setEditingSessionId(null);
    setDeletingSessionId(sessionId);
  }, [closeSessionContextMenu, sessionContextMenu]);

  const handleCancelSessionDelete = useCallback((event, sessionId) => {
    event?.stopPropagation();
    if (deletingSessionBusyId) return;
    setDeletingSessionId(null);
    restoreSessionActionFocus(sessionId);
  }, [deletingSessionBusyId, restoreSessionActionFocus]);

  const handleCancelSessionRename = useCallback((event, sessionId) => {
    event?.stopPropagation();
    setEditingSessionId(null);
    restoreSessionActionFocus(sessionId);
  }, [restoreSessionActionFocus]);

  const handleSaveRename = useCallback(async (e, sessionId) => {
    e.stopPropagation();
    const cleanTitle = renameTitle.trim();
    if (!cleanTitle) return;
    try {
      await api.renameChatSession(sessionId, cleanTitle);
      setSessions((current) =>
        current.map((s) => (s._id === sessionId ? { ...s, title: cleanTitle } : s))
      );
      if (activeSessionId === sessionId) {
        setActiveSessionTitle(cleanTitle);
      }
      if (historySearchQuery) {
        void fetchHistorySearch(historySearchQuery);
      }
      setEditingSessionId(null);
      restoreSessionActionFocus(sessionId);
    } catch (err) {
      console.error("Failed to rename session:", err);
    }
  }, [
    activeSessionId,
    fetchHistorySearch,
    historySearchQuery,
    renameTitle,
    restoreSessionActionFocus,
  ]);

  const prepareAttachmentFiles = useCallback(async (files) => {
    if (childMode) return;
    if (assistantContext) {
      setAttachmentError("Medical training chat does not accept files or patient records.");
      return;
    }
    const selectedFiles = Array.from(files || []);
    if (!selectedFiles.length) return;

    const validationMessage = validateChatAttachmentSelection(selectedFiles, attachments);
    if (validationMessage) {
      setAttachmentError(validationMessage);
      return;
    }

    const preparationId = ++attachmentPrepSeqRef.current;
    const preparationEpoch = viewEpochRef.current;
    const isCurrentPreparation = () => mountedRef.current
      && viewEpochRef.current === preparationEpoch
      && attachmentPrepSeqRef.current === preparationId;
    setAttachmentError("");
    setPreparingAttachments(true);
    try {
      const prepared = await Promise.all(selectedFiles.map(prepareChatAttachment));
      if (!isCurrentPreparation()) return;
      const preparedValidationMessage = validateChatAttachmentSelection(
        prepared.map(({ name, type, size }) => ({ name, type, size })),
        attachments.map(({ name, type, size }) => ({ name, type, size })),
      );
      if (preparedValidationMessage) {
        setAttachmentError(preparedValidationMessage);
        return;
      }
      setAttachments((current) => [...current, ...prepared]);
    } catch (error) {
      if (!isCurrentPreparation()) return;
      setAttachmentError(error instanceof Error ? error.message : "The selected file could not be prepared.");
    } finally {
      if (isCurrentPreparation()) setPreparingAttachments(false);
    }
  }, [assistantContext, attachments, childMode]);

  const handleAttachmentInputChange = useCallback((event) => {
    const selectedFiles = Array.from(event.target.files || []);
    event.target.value = "";
    void prepareAttachmentFiles(selectedFiles);
  }, [prepareAttachmentFiles]);

  const clearAttachmentDragState = useCallback(() => {
    attachmentDragDepthRef.current = 0;
    setIsDraggingFiles(false);
  }, []);

  const handleChatDragEnter = useCallback((event) => {
    if (!hasChatFileDrag(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    if (childMode || assistantContext) {
      event.dataTransfer.dropEffect = "none";
      return;
    }
    attachmentDragDepthRef.current += 1;
    setIsDraggingFiles(true);
  }, [assistantContext, childMode]);

  const handleChatDragOver = useCallback((event) => {
    if (!hasChatFileDrag(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    if (childMode || assistantContext) {
      event.dataTransfer.dropEffect = "none";
      return;
    }
    event.dataTransfer.dropEffect = loading || preparingAttachments ? "none" : "copy";
  }, [assistantContext, childMode, loading, preparingAttachments]);

  const handleChatDragLeave = useCallback((event) => {
    if (attachmentDragDepthRef.current === 0) return;
    event.preventDefault();
    event.stopPropagation();
    attachmentDragDepthRef.current = Math.max(0, attachmentDragDepthRef.current - 1);
    if (attachmentDragDepthRef.current === 0) setIsDraggingFiles(false);
  }, []);

  const handleChatDrop = useCallback((event) => {
    const isFileDrop = hasChatFileDrag(event.dataTransfer);
    clearAttachmentDragState();
    if (!isFileDrop) return;
    event.preventDefault();
    event.stopPropagation();
    if (childMode || assistantContext) return;

    const droppedFiles = getChatDroppedFiles(event.dataTransfer);
    if (!droppedFiles.length) return;
    if (loading || preparingAttachments) {
      setAttachmentError("Wait for the current response or file preparation to finish.");
      return;
    }
    void prepareAttachmentFiles(droppedFiles);
  }, [assistantContext, childMode, clearAttachmentDragState, loading, prepareAttachmentFiles, preparingAttachments]);

  useEffect(() => {
    if (!open) clearAttachmentDragState();
  }, [clearAttachmentDragState, open]);

  const handleRemoveAttachment = useCallback((attachmentId) => {
    setAttachments((current) => current.filter((attachment) => attachment.id !== attachmentId));
    setAttachmentError("");
  }, []);

  const sendMessage = useCallback(
    async (message = input, options = {}) => {
      const selectedAttachments = childMode || assistantContext
        ? []
        : (Array.isArray(options.attachments) ? options.attachments : attachments);
      const cleanMessage = typeof message === "string" ? message.trim() : "";
      const finalMessage = cleanMessage || (selectedAttachments.length ? DEFAULT_ATTACHMENT_PROMPT : "");
      const acceptance = getChatMessageAcceptance({
        attachmentCount: selectedAttachments.length,
        loading,
        message: finalMessage,
        preparingAttachments,
        sending: isSendingRef.current,
      });
      if (!acceptance.accepted) return acceptance;

      const messageAttachments = selectedAttachments.map((attachment) => ({
        ...chatAttachmentMetadata(attachment),
        ...(attachment.type.startsWith("image/") ? { dataUrl: attachment.dataUrl } : {}),
      }));
      const materialSuggestions = childMode || assistantContext || selectedAttachments.length
        ? []
        : buildChatMaterialSuggestions({
            academicProfile,
            academicLevel,
            academicTrack,
            message: finalMessage,
            metrics,
            subjects,
          });
      const userMessage = {
        id: `${Date.now()}-user`,
        role: "user",
        text: finalMessage,
        ...(messageAttachments.length ? { attachments: messageAttachments } : {}),
      };

      setMessages((current) => [...current, userMessage]);
      setInput(options.keepInput ? cleanMessage : "");
      setAttachments([]);
      setAttachmentError("");
      options.onAccepted?.(acceptance);

      const outlineRequested = isChatSubjectOutlineRequest(finalMessage);
      const localCommand = childMode || assistantContext || selectedAttachments.length || outlineRequested
        ? null
        : resolveLocalAssistantCommand(finalMessage, {
            academicProfileId: academicProfileDataId,
            availableRoutes,
            metrics,
            onReset,
            setDarkMode,
            navigate,
          });

      if (localCommand) {
        setMessages((current) => [
          ...current,
          {
            id: `${Date.now()}-assistant-local`,
            role: "assistant",
            text: localCommand.response,
          },
        ]);
        return acceptance;
      }

      if (hasInsufficientCredits(AI_FEATURES.CHAT)) {
        setInput(cleanMessage);
        setAttachments(selectedAttachments);
        setMessages((current) => [...current, {
          id: `${Date.now()}-assistant-quota`,
          role: "assistant",
          text: getAiRequestErrorMessage({ code: "AI_USER_QUOTA_EXHAUSTED" }),
          ...(materialSuggestions.length ? { materials: materialSuggestions } : {}),
        }]);
        return acceptance;
      }

      const requestId = ++chatRequestSeqRef.current;
      const requestEpoch = viewEpochRef.current;
      const originSessionId = activeSessionId;
      const isCurrentRequest = () => mountedRef.current
        && viewEpochRef.current === requestEpoch
        && chatRequestSeqRef.current === requestId;
      isSendingRef.current = true;
      setGeneratingResponse(true);
      setLoading(true);

      try {
        const payload = await api.post("/api/study-assistant/chat", {
          message: finalMessage,
          sessionId: originSessionId,
          plannerContext,
          assistantContext,
          supportsSubjectOutlines: acceptsSubjectOutlines && !assistantContext,
          supportsVisuals: !childMode && !assistantContext,
          materials: materialSuggestions,
          attachments: selectedAttachments.map(({ name, type, size, dataUrl }) => ({
            name,
            type,
            size,
            dataUrl,
          })),
        }, {
          timeoutMs: selectedAttachments.length ? 105000 : 70000,
          headers: { "Idempotency-Key": createAiIdempotencyKey() },
        });
        if (!isCurrentRequest()) return acceptance;
        const returnedAssistantContext = normalizeChatAssistantContext(payload.assistantContext);
        if (returnedAssistantContext) setAssistantContext(returnedAssistantContext);

        const reply = payload.reply?.trim() || "I couldn't generate a response for that request.";
        const returnedMaterials = normalizeChatMaterialSuggestions(payload.materials);
        const replyMaterials = returnedMaterials.length ? returnedMaterials : materialSuggestions;
        const subjectOutline = !childMode && !assistantContext
          ? normalizeChatSubjectOutline(payload.subjectOutline)
          : null;
        const visual = !childMode && !assistantContext ? normalizeStudyVisual(payload.visual) : null;

        setMessages((current) => [
          ...current.map(item => item === userMessage && payload.userMessageId
            ? { ...item, id: payload.userMessageId, saved: true } : item),
          {
            id: payload.assistantMessageId || `${Date.now()}-assistant`,
            saved: Boolean(payload.assistantMessageId),
            role: "assistant",
            text: reply,
            ...(replyMaterials.length ? { materials: replyMaterials } : {}),
            ...(subjectOutline ? { subjectOutline } : {}),
            ...(visual ? { visual } : {}),
          },
        ]);

        if (payload.sessionId) {
          const isNew = !originSessionId;
          setActiveSessionId(payload.sessionId);
          if (payload.sessionTitle) {
            setActiveSessionTitle(payload.sessionTitle);
          }
          if (isNew) {
            fetchSessions();
          } else {
            setSessions((current) => {
              const hasMatch = current.some((session) => session._id === payload.sessionId);
              if (!hasMatch) return current;

              return sortChatSessionsPinnedFirst(
                current.map((session) => session._id === payload.sessionId
                  ? {
                      ...session,
                      title: payload.sessionTitle || session.title,
                      updatedAt: new Date().toISOString(),
                    }
                  : session),
              );
            });
          }
          if (historySearchQuery) {
            void fetchHistorySearch(historySearchQuery);
          }
        }

        setAssistantStatus({
          available: true,
          model: payload.model || assistantStatus.model,
          message: "",
        });
      } catch (err) {
        if (!isCurrentRequest()) return acceptance;
        console.error("Study assistant error:", err);
        const errorMessage = getAiRequestErrorMessage(err, "Unable to reach the AI assistant.");
        const isApiError = err instanceof Error && err.message && err.message !== "Failed to fetch";
        setAttachments(selectedAttachments);
        if (!options.keepInput) setInput(cleanMessage);
        const replyText = isApiError
          ? `Error: ${errorMessage}`
          : assistantContext
            ? "Medical training chat is temporarily unavailable. Keep this as a fictional, de-identified conceptual exercise and retry shortly."
          : selectedAttachments.length
            ? "I couldn't reach the assistant to analyze that file. Your files are still attached below so you can retry."
          : outlineRequested
            ? "I couldn't generate the subject outline. Please try again shortly."
            : buildFallbackReply(finalMessage, metrics);

        setMessages((current) => [
          ...current,
          {
            id: `${Date.now()}-assistant-fallback`,
            role: "assistant",
            text: replyText,
            ...(materialSuggestions.length ? { materials: materialSuggestions } : {}),
          },
        ]);
      } finally {
        if (isCurrentRequest()) {
          isSendingRef.current = false;
          setGeneratingResponse(false);
          setLoading(false);
        }
      }
      return acceptance;
    },
    [
      acceptsSubjectOutlines,
      activeSessionId,
      academicProfile,
      academicLevel,
      academicTrack,
      assistantContext,
      assistantStatus.model,
      attachments,
      academicProfileDataId,
      availableRoutes,
      childMode,
      fetchHistorySearch,
      fetchSessions,
      historySearchQuery,
      input,
      loading,
      metrics,
      navigate,
      hasInsufficientCredits,
      onReset,
      plannerContext,
      preparingAttachments,
      setDarkMode,
      subjects,
    ]
  );

  useEffect(() => {
    if (!pendingAutoSendMessage) return;
    const message = pendingAutoSendMessage;
    setPendingAutoSendMessage("");
    void sendMessage(message);
  }, [pendingAutoSendMessage, sendMessage]);

  useEffect(() => {
    let statusRequest = 0;
    const getStatus = async () => {
      const request = ++statusRequest;
      try {
        const payload = await api.get("/api/study-assistant/status", { academicProfileId: academicProfileDataId, cache: "no-store" });
        if (request !== statusRequest) return;
        setAssistantStatus({
          available: Boolean(payload.available),
          model: payload.model || "",
          message: payload.message || "",
        });
      } catch {
        if (request !== statusRequest) return;
        setAssistantStatus({
          available: false,
          model: "",
          message: "Unable to reach the AI assistant service.",
        });
      }
    };

    getStatus();
    window.addEventListener(AI_SETTINGS_CHANGED_EVENT, getStatus);
    return () => {
      statusRequest += 1;
      window.removeEventListener(AI_SETTINGS_CHANGED_EVENT, getStatus);
    };
  }, [academicProfileDataId]);

  useEffect(() => {
    const openChatSession = (event) => {
      const sessionId = event.detail?.sessionId;
      openChat();
      if (sessionId) {
        fetchSessions();
        handleSelectSession(sessionId);
      }
    };

    window.sendToChatbot = (voiceText) => {
      openChat();
      return new Promise((resolve) => {
        let settled = false;
        const settle = (result) => {
          if (settled) return;
          settled = true;
          resolve(result || {
            accepted: false,
            reason: "error",
            message: "The AI assistant could not accept that message.",
          });
        };

        Promise.resolve(sendMessage(voiceText, { onAccepted: settle }))
          .then(settle)
          .catch(() => settle({
            accepted: false,
            reason: "error",
            message: "The AI assistant could not accept that message.",
          }));
      });
    };

    window.sendToChatbotAndWait = async (voiceText) => {
      openChat();
      return sendMessage(voiceText);
    };

    window.openStudyAssistant = openChat;
    window.toggleStudyAssistant = () => {
      if (open) {
        closeChat();
        return;
      }
      openChat();
    };

    // Allow the dashboard search bar to open the chatbot's file picker
    window.triggerChatAttachment = () => {
      if (assistantContext) {
        setAttachmentError("Medical training chat does not accept files or patient records.");
        return;
      }
      // Give the panel a frame to mount before clicking the hidden input
      window.requestAnimationFrame(() => {
        fileInputRef.current?.click();
      });
    };

    window.addChatbotAttachments = (files) => {
      void prepareAttachmentFiles(files);
    };
    window.removeChatbotAttachment = (id) => {
      setAttachments((current) => current.filter((a) => a.id !== id));
    };

    window.addEventListener("prepmatrixOpenChatSession", openChatSession);

    return () => {
      window.removeEventListener("prepmatrixOpenChatSession", openChatSession);
      delete window.sendToChatbot;
      delete window.sendToChatbotAndWait;
      delete window.openStudyAssistant;
      delete window.toggleStudyAssistant;
      delete window.triggerChatAttachment;
      delete window.addChatbotAttachments;
      delete window.removeChatbotAttachment;
    };
  }, [
    assistantContext,
    closeChat,
    fetchSessions,
    handleSelectSession,
    open,
    openChat,
    prepareAttachmentFiles,
    sendMessage,
  ]);

  // Broadcast attachment count to the dashboard so it can show a badge
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("chatAttachmentsChange", { detail: { count: attachments.length, attachments } }));
  }, [attachments]);

  useEffect(() => () => {
    const activeRecognition = chatRecognitionRef.current;
    if (activeRecognition) {
      activeRecognition.onstart = null;
      activeRecognition.onresult = null;
      activeRecognition.onerror = null;
      activeRecognition.onend = null;
      try {
        activeRecognition.abort?.();
      } catch {
        try {
          activeRecognition.stop?.();
        } catch {
          // Browser recognition may already be stopped.
        }
      }
      chatRecognitionRef.current = null;
    }
    resumeWakeAfterChatMicRef.current = false;
    window.dispatchEvent(new CustomEvent("voiceRecordingChange", { detail: { isRecording: false, source: "chatbot" } }));
  }, []);

  useEffect(() => {
    const messagePane = scrollRef.current;
    const lastMessage = messages[messages.length - 1];
    const completedAssistantReply = previousLoadingRef.current
      && !loading
      && lastMessage?.role === "assistant"
      && lastMessageRef.current;
    previousLoadingRef.current = loading;

    if (!messagePane) return;
    if (completedAssistantReply) {
      const paneBounds = messagePane.getBoundingClientRect();
      const messageBounds = lastMessageRef.current.getBoundingClientRect();
      messagePane.scrollTo({
        top: messagePane.scrollTop + messageBounds.top - paneBounds.top - 4,
        behavior: "smooth",
      });
      return;
    }

    messagePane.scrollTo({
      top: messagePane.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, loading]);

  useEffect(() => {
    if (isVoiceRecording) voicePillRef.current?.start();
    else voicePillRef.current?.stop();
  }, [isVoiceRecording]);

  const resumeWakeAfterChatMic = useCallback(() => {
    if (!resumeWakeAfterChatMicRef.current) return;
    resumeWakeAfterChatMicRef.current = false;
    if (readStoredWakeMode()) {
      window.studyVoiceAssistant?.setWakeMode?.(true);
    }
  }, []);

  const handleMicClick = useCallback(() => {
    const activeRecognition = chatRecognitionRef.current;
    if (activeRecognition) {
      voicePillRef.current?.stop();
      try {
        activeRecognition.stop();
      } catch {
        // Recognition may already be stopped by the browser.
      }
      chatRecognitionRef.current = null;
      setIsVoiceRecording(false);
      window.dispatchEvent(new CustomEvent("voiceRecordingChange", { detail: { isRecording: false, source: "chatbot" } }));
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      voicePillRef.current?.stop();
      setInput("Voice recognition is not supported in this browser.");
      return;
    }

    voicePillRef.current?.start();
    discardChatVoiceRef.current = false;
    setIsVoiceRecording(true);
    resumeWakeAfterChatMicRef.current = readStoredWakeMode();
    if (resumeWakeAfterChatMicRef.current) {
      window.studyVoiceAssistant?.pauseWakeListening?.();
    } else {
      window.studyVoiceAssistant?.stopWakeListening?.();
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;
    recognition.lang = "en-IN";
    chatRecognitionRef.current = recognition;

    let finalTranscript = "";
    let heardSpeech = false;

    recognition.onstart = () => {
      setIsVoiceRecording(true);
      window.dispatchEvent(new CustomEvent("voiceRecordingChange", { detail: { isRecording: true, source: "chatbot" } }));
    };

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || "")
        .join(" ")
        .trim();

      if (transcript) {
        heardSpeech = true;
        finalTranscript = transcript;
        setInput(transcript);
      }
    };

    recognition.onerror = (event) => {
      if (event.error !== "aborted" && event.error !== "no-speech") {
        setInput(`Voice recognition error: ${event.error}.`);
      }
    };

    recognition.onend = () => {
      chatRecognitionRef.current = null;
      voicePillRef.current?.stop();
      setIsVoiceRecording(false);
      window.dispatchEvent(new CustomEvent("voiceRecordingChange", { detail: { isRecording: false, source: "chatbot" } }));

      const spokenText = finalTranscript.trim();
      const shouldSend = !discardChatVoiceRef.current && heardSpeech && spokenText;
      discardChatVoiceRef.current = false;
      if (shouldSend) {
        setInput(spokenText);
        void (async () => {
          try {
            await sendMessage(spokenText, { keepInput: true });
          } catch (error) {
            console.error("Could not send dictated chat message:", error);
          } finally {
            resumeWakeAfterChatMic();
          }
        })();
      } else {
        resumeWakeAfterChatMic();
      }
    };

    try {
      recognition.start();
    } catch {
      chatRecognitionRef.current = null;
      voicePillRef.current?.stop();
      setIsVoiceRecording(false);
      window.dispatchEvent(new CustomEvent("voiceRecordingChange", { detail: { isRecording: false, source: "chatbot" } }));
      resumeWakeAfterChatMic();
    }
  }, [resumeWakeAfterChatMic, sendMessage]);

  useEffect(() => {
    window.toggleChatMic = () => {
      window.requestAnimationFrame(() => handleMicClick());
    };
    return () => {
      delete window.toggleChatMic;
    };
  }, [handleMicClick]);

  const companionStatus = useMemo(() => {
    if (isVoiceRecording) {
      return { message: "I’m listening. Tell me what you want to study.", state: "thinking" };
    }
    if (loading) {
      return { message: "Thinking through your question…", state: "thinking" };
    }
    if (attachments.length) {
      return {
        message: `${attachments.length} file${attachments.length === 1 ? "" : "s"} ready. Add a question or send for an overview.`,
        state: "idle",
      };
    }
    if (input.trim()) {
      return { message: "Your question is ready. Send it when you are ready.", state: "idle" };
    }

    const latestMessage = messages[messages.length - 1];
    if (latestMessage?.role === "assistant" && latestMessage.id !== "intro") {
      return { message: "Answer ready. Review it, then try one example yourself.", state: "answer" };
    }
    if (latestMessage?.role === "user") {
      return { message: "Question received. I’m getting it into focus.", state: "thinking" };
    }

    return { message: "One focused topic today is real progress.", state: "idle" };
  }, [attachments.length, input, isVoiceRecording, loading, messages]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("prepmatrixPetStatusChange", {
      detail: { message: companionStatus.message, state: companionStatus.state },
    }));
  }, [companionStatus]);

  return (
    <>
      <input
        accept={CHAT_ATTACHMENT_ACCEPT}
        className="chat-file-input"
        multiple
        onChange={handleAttachmentInputChange}
        ref={fileInputRef}
        tabIndex={-1}
        type="file"
        style={{ display: "none" }}
      />

      {(open || isClosing) ? createPortal(
        <>
          <div
            aria-hidden="true"
            className={`chat-modal-backdrop${isClosing ? " is-closing" : ""}`}
            onClick={closeChat}
            role="presentation"
          />
          <section
            aria-hidden={isClosing || undefined}
            aria-label={chatExperience.heading}
            aria-modal={isClosing ? undefined : "true"}
            className={`chatbot sidebar-chatbot-portal${childMode ? " is-kids-chat" : ""}${isClosing ? " is-closing" : ""}`}
            inert={isClosing ? "" : undefined}
            onKeyDown={handleChatDialogKeyDown}
            ref={chatDialogRef}
            role="dialog"
            tabIndex={-1}
          >
            <div className="chat-pet-rail">
              <ChatStudyPet message={companionStatus.message} state={companionStatus.state} />
            </div>
            <div className="chat-box">
            
            {/* Sliding backdrop remains mounted so both open and close can animate. */}
            <div
              aria-hidden={!historyOpen}
              className={`chat-history-backdrop ${historyOpen ? "open" : ""}`}
              onClick={() => setHistoryOpen(false)}
            />

            {/* Left Panel: Chat History */}
            <aside
              aria-hidden={!historyOpen}
              className={`chat-history-sidebar ${historyOpen ? "open" : "collapsed"}`}
              id="chat-history-drawer"
            >
              <div className="sidebar-history-header">
                <div className="history-header-actions">
                  {showClearHistoryConfirm ? (
                    <div className="chat-clear-confirm-inline inline-destructive-confirm">
                      <span className="confirm-text">Clear all?</span>
                      <div className="compact-confirm-actions">
                        <button
                          aria-label="Confirm clearing all conversations"
                          className="compact-confirm-btn is-confirm confirm-yes-btn"
                          disabled={clearingSessions}
                          onClick={handleClearAllChats}
                          title="Yes, clear all"
                          type="button"
                        >
                          <Check aria-hidden="true" size={13} />
                        </button>
                        <button
                          aria-label="Cancel clearing conversations"
                          className="compact-confirm-btn is-cancel confirm-no-btn"
                          onClick={() => setShowClearHistoryConfirm(false)}
                          title="Cancel"
                          type="button"
                        >
                          <X aria-hidden="true" size={13} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        className="new-chat-btn"
                        onClick={handleNewChat}
                        title="New conversation"
                        type="button"
                      >
                        <Plus size={14} />
                        <span>New</span>
                      </button>
                      <button
                        className="clear-all-chats-btn"
                        disabled={sessions.length === 0 || clearingSessions}
                        onClick={() => setShowClearHistoryConfirm(true)}
                        title="Clear all chats"
                        type="button"
                      >
                        {clearingSessions ? <Loader2 size={14} className="spinner" /> : <Trash2 size={14} />}
                        <span>Clear all</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="chat-history-search-panel">
                <div className="chat-history-search-field" role="search">
                  {historySearchLoading ? (
                    <Loader2 aria-hidden="true" className="spinner" size={15} />
                  ) : (
                    <Search aria-hidden="true" size={15} />
                  )}
                  <input
                    aria-controls="chat-history-session-list"
                    aria-label="Search chat history"
                    autoComplete="off"
                    maxLength={120}
                    onChange={(event) => {
                      setHistorySearch(event.target.value);
                      setEditingSessionId(null);
                      setDeletingSessionId(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        setHistorySearch("");
                        event.currentTarget.blur();
                      }
                    }}
                    placeholder="Search titles & messages"
                    type="search"
                    value={historySearch}
                  />
                  {historySearch ? (
                    <button
                      aria-label="Clear chat history search"
                      className="chat-history-search-clear"
                      onClick={() => setHistorySearch("")}
                      title="Clear search"
                      type="button"
                    >
                      <X aria-hidden="true" size={13} />
                    </button>
                  ) : null}
                </div>
                <h3>Chat History</h3>
                {(historySearchError || historySearchQuery) && (
                  <span
                    aria-live="polite"
                    className={`chat-history-search-status${historySearchError ? " is-error" : ""}`}
                  >
                    {historySearchError
                      || (historySearchLoading
                        ? "Searching titles and messages..."
                        : `${visibleSessions.length} result${visibleSessions.length === 1 ? "" : "s"} found`)}
                  </span>
                )}
              </div>

              <div className="history-sessions-list" id="chat-history-session-list">
                {sessionsLoading && !historySearchQuery && (
                  <div className="history-loading">
                    <Loader2 size={16} className="spinner" />
                    <span>Loading chats...</span>
                  </div>
                )}

                {!sessionsLoading && !historySearchQuery && sessions.length === 0 && (
                  <div className="history-empty">
                    No recent chats
                  </div>
                )}

                {historySearchQuery && historySearchLoading && visibleSessions.length === 0 && (
                  <div className="history-loading">
                    <Loader2 size={16} className="spinner" />
                    <span>Searching chats...</span>
                  </div>
                )}

                {historySearchQuery && !historySearchLoading && visibleSessions.length === 0 && (
                  <div className="history-empty">
                    No chats match &ldquo;{historySearchQuery}&rdquo;
                  </div>
                )}

                {visibleSessions.map((s) => {
                  const isActive = s._id === activeSessionId;
                  const isEditing = s._id === editingSessionId;
                  const isActionsMenuOpen = s._id === sessionContextMenu?.sessionId;
                  const isDeleting = s._id === deletingSessionBusyId;

                  return (
                    <div
                      key={s._id}
                      className={`history-session-item${isActive ? " active" : ""}${s.pinned === true ? " pinned" : ""}${isActionsMenuOpen ? " actions-open" : ""}`}
                      onClick={() => !isEditing && deletingSessionId !== s._id && handleSelectSession(s._id)}
                      onContextMenu={(event) => handleOpenSessionContextMenu(event, s)}
                    >
                      {s.branchOf ? <GitBranch aria-label="Branch" size={14} className="session-icon" />
                        : <MessageSquare size={14} className="session-icon" />}

                      {isEditing ? (
                        <div className="rename-input-wrap" onClick={(e) => e.stopPropagation()}>
                          <input
                            aria-label={`Edit title for ${s.title}`}
                            autoFocus
                            onChange={(e) => setRenameTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveRename(e, s._id);
                              if (e.key === "Escape") handleCancelSessionRename(e, s._id);
                            }}
                            type="text"
                            value={renameTitle}
                          />
                          <button aria-label={`Save title for ${s.title}`} onClick={(e) => handleSaveRename(e, s._id)} type="button">
                            <Check aria-hidden="true" size={12} />
                          </button>
                          <button aria-label={`Cancel editing ${s.title}`} onClick={(event) => handleCancelSessionRename(event, s._id)} type="button">
                            <X aria-hidden="true" size={12} />
                          </button>
                        </div>
                      ) : deletingSessionId === s._id ? (
                        <div
                          aria-label={`Confirm deleting ${s.title}`}
                          className="delete-confirm-wrap"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(event) => {
                            if (event.key === "Escape" && !isDeleting) {
                              event.preventDefault();
                              handleCancelSessionDelete(event, s._id);
                            }
                          }}
                          role="group"
                        >
                          <span className="delete-confirm-text">Delete?</span>
                          <div className="compact-confirm-actions">
                            <button
                              aria-busy={isDeleting}
                              aria-label={`Confirm deleting ${s.title}`}
                              className="compact-confirm-btn is-confirm delete-yes-btn"
                              disabled={isDeleting}
                              onClick={(e) => handleDeleteSession(e, s._id)}
                              title="Yes, delete"
                              type="button"
                            >
                              {isDeleting ? (
                                <Loader2 aria-hidden="true" className="spinner" size={13} />
                              ) : (
                                <Check aria-hidden="true" size={13} />
                              )}
                            </button>
                            <button
                              aria-label={`Cancel deleting ${s.title}`}
                              autoFocus
                              className="compact-confirm-btn is-cancel delete-no-btn"
                              disabled={isDeleting}
                              onClick={(event) => handleCancelSessionDelete(event, s._id)}
                              ref={deleteSessionCancelRef}
                              title="Cancel"
                              type="button"
                            >
                              <X aria-hidden="true" size={13} />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <span className="session-title" title={s.title}>
                            {s.title}
                          </span>
                          {s.pinned === true ? (
                            <Pin aria-label="Pinned chat" className="session-pin-indicator" size={12} />
                          ) : null}
                          <div className="session-actions">
                            <button
                              aria-controls={isActionsMenuOpen ? "chat-session-actions-menu" : undefined}
                              aria-expanded={isActionsMenuOpen}
                              aria-haspopup="menu"
                              aria-label={`Open actions for ${s.title}`}
                              className="session-more-actions-btn"
                              data-session-id={s._id}
                              onClick={(event) => handleToggleSessionActionsMenu(event, s)}
                              title="Chat actions"
                              type="button"
                            >
                              <Ellipsis aria-hidden="true" size={15} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </aside>

            {/* Right Panel: Active Chat */}
            <div
              className={`chat-main${isNewChat ? " is-new-chat" : ""}${isDraggingFiles ? " is-file-dragging" : ""}`}
              onDragEnter={handleChatDragEnter}
              onDragLeave={handleChatDragLeave}
              onDragOver={handleChatDragOver}
              onDrop={handleChatDrop}
            >
              {isDraggingFiles ? (
                <div aria-live="polite" className="chat-drop-overlay" role="status">
                  <div className="chat-drop-overlay-card">
                    <span className="chat-drop-overlay-icon">
                      <UploadCloud aria-hidden="true" size={26} strokeWidth={1.9} />
                    </span>
                    <strong>
                      {loading || preparingAttachments
                        ? "Attachments temporarily unavailable"
                        : "Drop files to attach"}
                    </strong>
                    <span>
                      {loading || preparingAttachments
                        ? "Wait for the current response or file preparation to finish."
                        : `JPG, PNG, WebP, PDF, or PPTX · up to ${MAX_CHAT_ATTACHMENTS} files`}
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="chat-header">
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <button
                    aria-controls="chat-history-drawer"
                    aria-expanded={historyOpen}
                    aria-label={historyOpen ? "Close chat history" : "Open chat history"}
                    className={`history-toggle-btn ${historyOpen ? "is-open" : ""}`}
                    onClick={() => setHistoryOpen((current) => !current)}
                    title={historyOpen ? "Hide chat history" : "Show chat history"}
                    type="button"
                  >
                    {historyOpen ? (
                      <PanelLeftClose aria-hidden="true" size={17} strokeWidth={2.3} />
                    ) : (
                      <PanelLeftOpen aria-hidden="true" size={17} strokeWidth={2.3} />
                    )}
                  </button>
                  <div className="chat-heading-copy">
                    <strong>{activeSessionId ? activeSessionTitle : chatExperience.heading}</strong>
                    {chatExperience.subtitle && <span>{chatExperience.subtitle}</span>}
                  </div>
                </div>

                <div className="chat-header-actions">
                  {!childMode && messages.some(m => m.text?.trim()) && (
                    <StudyShare compact className="chat-share-btn" iconSize={16} label="Share AI chat" onView={closeChat}
                      item={() => chatItem(activeSessionTitle, messages)} />
                  )}
                  <button aria-label="Close study assistant chat" className="chat-close-btn" onClick={closeChat} type="button">
                    <X size={16} />
                  </button>
                </div>
              </div>

              {(branchOf || childChats.length > 0) && (
                <div className="chat-branches" aria-label="Related conversations" role="group">
                  {branchOf && (
                    <button type="button" disabled={loading || !parentChat}
                      onClick={() => handleSelectSession(branchOf.sessionId)}
                      title={parentChat?.title || "Original conversation unavailable"}>
                      <CornerLeftUp size={14} />
                      {parentChat ? "Original chat" : "Original unavailable"} · message {branchOf.position}
                    </button>
                  )}
                  {childChats.length > 0 && (
                    <label>
                      <GitBranch size={14} />
                      <select aria-label="Open a branch" disabled={loading} value=""
                        onChange={event => handleSelectSession(event.target.value)}>
                        <option value="" disabled>{childChats.length === 1 ? "1 branch" : childChats.length + " branches"}</option>
                        {childChats.map((chat, index) => (
                          <option key={chat._id} value={chat._id}>
                            {index + 1}. {chat.title} · message {chat.branchOf.position}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
              <div className="chat-messages" ref={scrollRef}>
                {isNewChat ? (
                  <div className="chat-new-chat-prompt">
                    <h2>{newChatPrompt}</h2>
                    <p>Get explanations, summaries, and study strategies tailored to your plan.</p>
                  </div>
                ) : null}
                {messages.map((message, messageIndex) => (
                  <div
                    className={`chat-message ${message.role}`}
                    key={message.id}
                    ref={messageIndex === messages.length - 1 ? lastMessageRef : null}
                  >
                    {Array.isArray(message.attachments) && message.attachments.length ? (
                      <div className="chat-message-attachments">
                        {message.attachments.map((attachment, index) => {
                          const isImage = attachment.type?.startsWith("image/");
                          return (
                            <div
                              className="chat-message-attachment"
                              key={`${message.id}-${attachment.name}-${index}`}
                            >
                              <span className="chat-message-attachment-preview">
                                {isImage && attachment.dataUrl ? (
                                  <img alt="" aria-hidden="true" src={attachment.dataUrl} />
                                ) : isImage ? (
                                  <ImageIcon aria-hidden="true" size={15} />
                                ) : (
                                  <FileText aria-hidden="true" size={15} />
                                )}
                              </span>
                              <span className="chat-message-attachment-copy">
                                <strong title={attachment.name}>{attachment.name}</strong>
                                <small>{formatChatFileSize(attachment.size)}</small>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                    <ChatMessageText
                      linksAllowed={!childMode}
                      onExecuteCode={!childMode && message.role === "assistant"
                        ? handleExecuteCode
                        : undefined}
                      text={message.text}
                      youtubeContext={!childMode
                        && message.role === "assistant"
                        && /\byou\s*tube\b|\byoutube\b/iu.test(message.text)}
                    />
                    {!childMode && message.role === "assistant" && message.visual ? (
                      <Suspense fallback={null}>
                        <StudyVisual
                          models={liveModelsFor({
                            title: message.visual.title,
                            text: [message.text, ...studyVisualLines(message.visual)].join("\n"),
                          })}
                          visual={message.visual}
                        />
                      </Suspense>
                    ) : null}
                    {!childMode && !assistantContext && message.role === "assistant" && onAddSubjectOutline ? (
                      <ChatSubjectOutlineCard
                        academicProfileDataId={academicProfileDataId}
                        key={`${academicProfileDataId}:${message.id}`}
                        onAdd={onAddSubjectOutline}
                        onOpenSubject={(subjectName) => {
                          closeChat();
                          navigate("/subjects#subject-library", { state: { subjectName } });
                        }}
                        outline={message.subjectOutline}
                        subjects={subjects}
                      />
                    ) : null}
                    {!childMode && !assistantContext ? (
                      <ChatMaterialSuggestions
                        academicLevel={academicLevel}
                        academicTrack={academicTrack}
                        materials={message.materials}
                        onOpenMaterials={() => {
                          setOpen(false);
                          navigate("/resources");
                        }}
                        onSaveBookmark={onSaveBookmark}
                        savedMaterialLinks={savedMaterialLinks}
                      />
                    ) : null}
                    {activeSessionId && message.saved && message.id && (
                      <button
                        aria-label={`Branch from message ${messageIndex + 1}`}
                        className="chat-message-copy-btn chat-message-branch"
                        disabled={loading || preparingAttachments || isVoiceRecording}
                        onClick={() => handleSelectSession(activeSessionId, message.id)}
                        title="Branch into a new chat from here"
                        type="button"
                      >
                        <GitBranch size={14} strokeWidth={2.2} />
                      </button>
                    )}
                    <button
                      aria-label="Copy chat message"
                      className="chat-message-copy-btn"
                      onClick={() => handleCopyMessage([
                        message.text,
                        message.role === "assistant" ? formatChatSubjectOutline(message.subjectOutline) : "",
                        message.role === "assistant" ? studyVisualLines(message.visual).join("\n") : "",
                      ].filter(Boolean).join("\n\n"))}
                      title="Copy"
                      type="button"
                    >
                      <Copy size={13} strokeWidth={2.2} />
                    </button>
                  </div>
                ))}

                {loading && generatingResponse ? (
                  <div className="chat-thinking-line">
                    <ThoughtLine
                      breathDepth={0.42}
                      breathPeriod={1.6}
                      collapseOnSettle={false}
                      collapsible={false}
                      color="var(--text-muted)"
                      fontSize={14}
                      glyphColor="var(--accent)"
                      label="Thinking…"
                      shimmerDuration={1.8}
                      showTimer
                      working
                    />
                  </div>
                ) : loading ? (
                  <div
                    aria-live="polite"
                    className="chat-message assistant thinking-message chat-loading-message"
                    role="status"
                  >
                    <Loader2 size={14} className="spinner" />
                    <span>Loading chat...</span>
                  </div>
                ) : null}
              </div>

              <div className="chat-input">
                {attachmentError ? (
                  <div className="chat-attachment-error" role="alert">
                    {attachmentError}
                  </div>
                ) : null}

                {!childMode && !assistantContext && (attachments.length || preparingAttachments) ? (
                  <div aria-label="Selected attachments" className="chat-attachment-tray">
                    {attachments.map((attachment) => (
                      <div className="chat-attachment-chip" key={attachment.id}>
                        <span className="chat-attachment-preview">
                          {attachment.type.startsWith("image/") ? (
                            <img alt="" aria-hidden="true" src={attachment.dataUrl} />
                          ) : (
                            <FileText aria-hidden="true" size={16} />
                          )}
                        </span>
                        <span className="chat-attachment-copy">
                          <strong title={attachment.name}>{attachment.name}</strong>
                          <small>{formatChatFileSize(attachment.originalSize || attachment.size)}</small>
                        </span>
                        <button
                          aria-label={`Remove ${attachment.name}`}
                          className="chat-attachment-remove"
                          disabled={preparingAttachments}
                          onClick={() => handleRemoveAttachment(attachment.id)}
                          title="Remove attachment"
                          type="button"
                        >
                          <X aria-hidden="true" size={12} />
                        </button>
                      </div>
                    ))}
                    {preparingAttachments ? (
                      <div className="chat-attachment-chip is-preparing" role="status">
                        <Loader2 aria-hidden="true" className="spinner" size={15} />
                        <span>Preparing file...</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {hasInsufficientCredits(AI_FEATURES.CHAT) && (
                  <div className="chat-credit-row">
                    <span>Local commands still work. AI credits reset next month.</span>
                  </div>
                )}
                <div className={`chat-composer-row${isVoiceRecording ? " is-voice-listening" : ""}`}>
                <div className="chat-composer-field">
                  <textarea
                    aria-label="Message study assistant"
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        sendMessage();
                      }
                    }}
                    placeholder={
                      childMode
                        ? "Ask a learning question..."
                        : assistantContext
                          ? "Ask about this fictional conceptual exercise..."
                        : attachments.length ? "Ask about the attached file..."
                        : branchOf ? "Explore another explanation in this branch…" : "Ask anything..."
                    }
                    value={input}
                    className="chat-input-field"
                    ref={chatInputRef}
                    rows={1}
                  />
                  <button
                    aria-label="Send message"
                    className="chat-icon-btn chat-send-btn"
                    disabled={loading || preparingAttachments || (!input.trim() && !attachments.length) || (attachments.length > 0 && hasInsufficientCredits(AI_FEATURES.CHAT))}
                    onClick={() => sendMessage()}
                    type="button"
                    title={attachments.length > 0 && hasInsufficientCredits(AI_FEATURES.CHAT) ? "Not enough AI credits for this request" : "Send message"}
                  >
                    <Send size={16} />
                  </button>
                </div>
                {!childMode && !assistantContext ? <button
                  aria-label="Attach images, PDF, or PowerPoint files"
                  className={`chat-icon-btn chat-upload-btn${attachments.length ? " has-attachments" : ""}`}
                  disabled={loading || preparingAttachments || attachments.length >= MAX_CHAT_ATTACHMENTS}
                  onClick={() => fileInputRef.current?.click()}
                  type="button"
                  title={attachments.length >= MAX_CHAT_ATTACHMENTS ? `Maximum ${MAX_CHAT_ATTACHMENTS} files attached` : "Attach images, PDF, or PowerPoint files"}
                >
                  {preparingAttachments ? <Loader2 aria-hidden="true" className="spinner" size={16} /> : <Paperclip aria-hidden="true" size={16} />}
                  {attachments.length ? <span className="chat-upload-count">{attachments.length}</span> : null}
                </button> : null}
                <span className={`chat-voice-pill-slot${isVoiceRecording ? " is-listening" : ""}`}>
                  <VoicePill
                    accentColor="var(--accent)"
                    ariaLabel="Start or stop voice recording"
                    background="var(--surface-strong)"
                    className="chat-voice-pill"
                    disabled={loading || preparingAttachments}
                    iconColor="var(--text-muted)"
                    mode="toggle"
                    onStart={handleMicClick}
                    onStop={({ reason }) => {
                      if (reason === "unmount" || reason === "external") return;
                      if (chatRecognitionRef.current) {
                        discardChatVoiceRef.current = reason === "cancel" || reason === "escape" || reason === "disabled";
                        handleMicClick();
                      }
                    }}
                    reactive="simulated"
                    ref={voicePillRef}
                    size={38}
                  />
                </span>
                </div>
              </div>
            </div>
            </div>
          </section>
          {!childMode && shareSessionId && (
            <ChatHistoryShare
              key={shareSessionId}
              sessionId={shareSessionId}
              onView={closeChat}
              close={() => {
                setShareSessionId(null);
                restoreSessionActionFocus(shareSessionId);
              }}
            />
          )}
          {sessionContextMenu ? (
            <div
              aria-label={`Chat actions for ${sessionContextMenu.title}`}
              className="chat-session-context-menu"
              id="chat-session-actions-menu"
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={handleSessionMenuKeyDown}
              ref={sessionContextMenuRef}
              role="menu"
              style={{ left: sessionContextMenu.left, top: sessionContextMenu.top }}
            >
              <button
                aria-busy={pinningSessionId === sessionContextMenu.sessionId}
                disabled={pinningSessionId === sessionContextMenu.sessionId}
                onClick={handleToggleSessionPin}
                role="menuitem"
                type="button"
              >
                {pinningSessionId === sessionContextMenu.sessionId ? (
                  <Loader2 aria-hidden="true" className="spinner" size={15} />
                ) : sessionContextMenu.pinned ? (
                  <PinOff aria-hidden="true" size={15} />
                ) : (
                  <Pin aria-hidden="true" size={15} />
                )}
                <span>{sessionContextMenu.pinned ? "Unpin" : "Pin"}</span>
              </button>
              <button onClick={handleEditSessionFromMenu} role="menuitem" type="button">
                <Edit2 aria-hidden="true" size={15} />
                <span>Edit</span>
              </button>
              {!childMode && (
                <button
                  onClick={() => {
                    setShareSessionId(sessionContextMenu.sessionId);
                    closeSessionContextMenu();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <Share2 aria-hidden="true" size={15} />
                  <span>Share</span>
                </button>
              )}
              <div aria-hidden="true" className="chat-session-menu-separator" role="separator" />
              <button
                className="is-danger"
                onClick={handleRequestSessionDeleteFromMenu}
                role="menuitem"
                type="button"
              >
                <Trash2 aria-hidden="true" size={15} />
                <span>Delete</span>
              </button>
            </div>
          ) : null}
        </>,
        document.body
      ) : null}
    </>
  );
}

export default Chatbot;

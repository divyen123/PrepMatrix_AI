import StudyShare from "../components/StudyShare";
import WorkspaceBackLink from "../components/WorkspaceBackLink";
import SelectionNoteButton from "../components/SelectionNoteButton";
import { scheduleItem } from "../utils/studyContent";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import CodeMatrixSetupReturn from "../components/CodeMatrixSetupReturn";
import { getCodeMatrixSetupSteps } from "../utils/codeMatrixProfile.js";
import { toast } from "../utils/toast";
import {
  ArrowLeft,
  BrainCircuit,
  CalendarDays,
  ChevronRight,
  Network,
} from "lucide-react";
import {
  enableStudyReminders,
  getPushNotificationErrorMessage,
  isPushNotificationSupported,
} from "../utils/pushNotifications";
import Timetable from "../components/Timetable";
import WorktreeMapper from "../components/WorktreeMapper";
import PredictiveMemoryReview from "../components/PredictiveMemoryReview";
import PlannerExamInvitation from "../components/PlannerExamInvitation";
import api from "../utils/apiClient";
import { learningTopicPath } from "../utils/learningNavigation.js";
import { buildMemoryReviewRoute } from "../utils/memoryReviewNavigation.js";
import { isEditableShortcutTarget } from "../utils/appKeyboardShortcuts.js";
import "./PlannerPage.css";

const PLANNER_DESTINATIONS = [
  {
    id: "schedule",
    path: "/planner/schedule",
    title: "Planner",
    description: "Build, rebalance, export, and recover your focused study schedule.",
    helper: "Schedule workspace",
    icon: CalendarDays,
  },
  {
    id: "worktree",
    path: "/planner/worktree",
    title: "Worktree",
    description: "Arrange concepts as a visual map and keep complex topics connected.",
    helper: "Visual workspace",
    icon: Network,
  },
  {
    id: "recall",
    path: "/planner/recall",
    title: "Recall session",
    description: "Run short active-recall checks before a concept reaches its forgetting point.",
    helper: "Three-minute checks",
    icon: BrainCircuit,
  },
];

const PLANNER_SUBPAGE_COPY = {
  schedule: {
    tag: "Schedule",
    title: "Generate, adjust, and recover your schedule",
    description: "",
  },
  worktree: {
    tag: "Worktree",
    title: "Build a visual map of your learning",
    description: "",
  },
  recall: {
    tag: "Recall session",
    title: "Recall what matters before it fades",
    description: "",
  },
};

function resolvePlannerView(pathname) {
  const normalizedPath = String(pathname || "").replace(/\/+$/u, "") || "/planner";
  if (normalizedPath === "/planner") return "hub";
  const destination = PLANNER_DESTINATIONS.find((item) => item.path === normalizedPath);
  return destination?.id || "";
}

function PlannerPage({
  academicProfile = {},
  academicProfileDataId = "",
  subjects,
  schedule,
  setSchedule,
  completed,
  setCompleted,
  scheduleStartDate,
  setScheduleStartDate,
  kidsMode = false,
  parentAccessGranted = true,
  plannerAttention = null,
  memoryReviewData = { schedule: [], completed: [] },
  setMemoryReviewData,
  onBeforeAttendExam,
  onClearSchedule,
}) {
  const navigate = useNavigate();
  const selectionScopeRef = useRef(null);
  const location = useLocation();
  const plannerView = resolvePlannerView(location.pathname);
  const [showPermissionBanner, setShowPermissionBanner] = useState(() => {
    return isPushNotificationSupported() && localStorage.getItem("prepmatrix_notifications_enabled") !== "true";
  });
  const [enablingReminders, setEnablingReminders] = useState(false);
  const [memoryNotebooks, setMemoryNotebooks] = useState([]);
  const [memoryNotebooksLoading, setMemoryNotebooksLoading] = useState(() => !kidsMode);
  const [memoryNotebooksError, setMemoryNotebooksError] = useState("");

  useEffect(() => {
    if (plannerView !== "hub") return undefined;

    const handlePlannerHubShortcut = (event) => {
      if (
        event.defaultPrevented
        || event.repeat
        || event.altKey
        || event.ctrlKey
        || event.metaKey
        || event.shiftKey
        || isEditableShortcutTarget(event.target)
        || document.querySelector('[aria-modal="true"]')
      ) return;

      const key = event.key.toLowerCase();
      if (key === "n" || key === "t") {
        event.preventDefault();
        navigate("/planner/schedule", {
          state: {
            ...(location.state || {}),
            plannerShortcutAction: key === "n" ? "new" : "today",
          },
        });
        return;
      }

      if (key === "c") {
        event.preventDefault();
        navigate("/planner/schedule");
        toast.info("Focus an incomplete planner task, then press C.", {
          toastId: "planner-shortcut-open-schedule",
        });
      }
    };

    document.addEventListener("keydown", handlePlannerHubShortcut);
    return () => document.removeEventListener("keydown", handlePlannerHubShortcut);
  }, [location.state, navigate, plannerView]);

  const clearPlannerShortcutAction = useCallback(() => {
    if (!location.state?.plannerShortcutAction) return;
    const nextState = { ...location.state };
    delete nextState.plannerShortcutAction;
    navigate({
      pathname: location.pathname,
      search: location.search,
      hash: location.hash,
    }, { replace: true, state: nextState });
  }, [location.hash, location.pathname, location.search, location.state, navigate]);


  useEffect(() => {
    if (kidsMode) {
      setMemoryNotebooksLoading(false);
      setMemoryNotebooksError("");
      setMemoryNotebooks([]);
      return undefined;
    }
    let active = true;
    setMemoryNotebooksLoading(true);
    setMemoryNotebooksError("");
    api.get("/api/learning-notebooks")
      .then((payload) => {
        if (active) setMemoryNotebooks(Array.isArray(payload?.notebooks) ? payload.notebooks : []);
      })
      .catch(() => {
        if (active) {
          setMemoryNotebooks([]);
          setMemoryNotebooksError("Memory checks could not be loaded. Please try again shortly.");
        }
      })
      .finally(() => {
        if (active) setMemoryNotebooksLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kidsMode]);

  const setRecallSchedule = useCallback((next) => {
    setMemoryReviewData?.((current) => ({
      ...current, schedule: typeof next === "function" ? next(current.schedule) : next,
    }));
  }, [setMemoryReviewData]);

  const setRecallCompleted = useCallback((next) => {
    setMemoryReviewData?.((current) => ({
      ...current, completed: typeof next === "function" ? next(current.completed) : next,
    }));
  }, [setMemoryReviewData]);

  const handleMemoryNotebookUpdated = useCallback(async (payload) => {
    const notebookId = String(payload?.notebook?.id || payload?.candidate?.notebookId || "").trim();
    const nodeId = String(payload?.nodeId || payload?.candidate?.nodeId || "").trim();
    const clientRecord = payload?.notebook?.memoryDecayState?.records?.[nodeId];
    const quizId = String(payload?.quizId || clientRecord?.lastQuizId || "").trim();
    if (!notebookId || !nodeId || !quizId) {
      throw new Error("This memory review is missing its notebook reference.");
    }

    const response = await api.post(
      `/api/learning-notebooks/${encodeURIComponent(notebookId)}/memory-quizzes/${encodeURIComponent(quizId)}/complete`,
      {
        nodeId,
        score: payload.score,
        confidence: payload.confidence,
        durationMinutes: payload.durationMinutes || 3,
      },
    );
    if (!response?.notebook) throw new Error("The saved memory review could not be reloaded.");
    setMemoryNotebooks((current) => {
      const exists = current.some((notebook) => notebook.id === response.notebook.id);
      return exists
        ? current.map((notebook) => (notebook.id === response.notebook.id ? response.notebook : notebook))
        : [response.notebook, ...current];
    });
    return response.notebook;
  }, []);

  const handleOpenScheduledMemoryReview = useCallback((task) => {
    navigate(buildMemoryReviewRoute(task));
  }, [navigate]);

  const handleEnableReminders = async () => {
    if (enablingReminders) return;
    setEnablingReminders(true);

    try {
      await enableStudyReminders();
      localStorage.setItem("prepmatrix_notifications_enabled", "true");
      toast.success("Action alerts enabled!");
      setShowPermissionBanner(false);
    } catch (error) {
      console.error("Push notification setup failed:", error);
      localStorage.setItem("prepmatrix_notifications_enabled", "false");
      toast.error(getPushNotificationErrorMessage(error));
    } finally {
      setEnablingReminders(false);
    }
  };

  if (!plannerView || (kidsMode && plannerView === "recall")) {
    return <Navigate replace to="/planner" />;
  }

  const subpageCopy = PLANNER_SUBPAGE_COPY[plannerView];
  const isScheduleEmpty = plannerView === "schedule" && subjects.length === 0;
  const visibleDestinations = kidsMode
    ? PLANNER_DESTINATIONS.filter((destination) => destination.id !== "recall")
    : PLANNER_DESTINATIONS;

  return (
    <section className={`page-stack planner-route-page${kidsMode ? " is-kids-planner" : ""}${isScheduleEmpty ? " has-no-subjects" : ""}`} ref={selectionScopeRef}>
      {plannerView === "schedule" && (
        <SelectionNoteButton scopeRef={selectionScopeRef} academicProfileId={academicProfileDataId} key={academicProfileDataId} />
      )}
      {plannerView === "schedule" && !kidsMode && (
        <PlannerExamInvitation schedule={schedule} completed={completed} setSchedule={setSchedule} onBeforeAttendExam={onBeforeAttendExam} />
      )}
      <CodeMatrixSetupReturn step="plan" complete={getCodeMatrixSetupSteps({ schedule })[2].complete} />
      {plannerView === "hub" ? (
        <>
          <div className="section-intro planner-hub-intro">
            <h2>{kidsMode ? "Choose what you want to work on" : "Choose your planning workspace"}</h2>
          </div>

          <nav aria-label="Planner workspaces" className="planner-hub-grid">
            {visibleDestinations.map((destination) => {
              const DestinationIcon = destination.icon;
              const showScheduleAttention = destination.id === "schedule"
                && plannerAttention?.active;
              const pendingCount = Math.max(
                0,
                Number.parseInt(plannerAttention?.pendingCount, 10) || 0,
              );
              return (
                <div className={`planner-hub-destination is-${destination.id}`} key={destination.id}>
                  <Link
                    aria-label={`Open ${destination.title}`}
                    className={`planner-hub-card is-${destination.id}`}
                    to={destination.path}
                  >
                    <span className="planner-hub-card-icon" aria-hidden="true">
                      <DestinationIcon size={23} strokeWidth={1.9} />
                    </span>
                    <span className="planner-hub-card-copy">
                      <strong>{destination.title}</strong>
                      <span>{destination.description}</span>
                    </span>
                    <span className="planner-hub-card-footer">
                      <span>{destination.helper}</span>
                      <ChevronRight aria-hidden="true" size={18} />
                    </span>
                  </Link>
                  {showScheduleAttention && (
                    <p
                      aria-live="polite"
                      className="planner-hub-attention-message"
                      role="status"
                    >
                      <span aria-hidden="true" className="planner-hub-attention-dot" />
                      <span>
                        Today&apos;s schedule is not complete
                        {pendingCount > 0
                          ? ` · ${pendingCount} task${pendingCount === 1 ? "" : "s"} remaining`
                          : ""}
                      </span>
                    </p>
                  )}
                </div>
              );
            })}
          </nav>
        </>
      ) : (
        <>
          <header className={`planner-subpage-header${plannerView === "schedule" && schedule.length === 0 ? " is-unplanned" : ""}`}>
            <div className="section-intro">
              <div className="planner-subpage-title-row">
                <WorkspaceBackLink
                  aria-label="Back to Planner workspaces"
                  className="planner-subpage-back page-back-control"
                  title="Back to Planner workspaces"
                  to="/planner"
                >
                  <ArrowLeft aria-hidden="true" size={19} />
                </WorkspaceBackLink>
                <h2>{kidsMode && plannerView === "schedule"
                ? "See today's learning path and mark each win"
                : subpageCopy.title}</h2>
                {plannerView === "recall" && <div id="planner-recall-badge-target" />}
              </div>
              {subpageCopy.description && <p>{subpageCopy.description}</p>}
            </div>
          </header>

          <div className={`planner-subpage-content is-${plannerView}`}>
            {plannerView === "schedule" && (
              <>
                {showPermissionBanner && !isScheduleEmpty && (
                  <article className="card info-card reminders-banner">
                    <div style={{ flex: 1 }}>
                      <h4 style={{ margin: "0 0 4px", fontSize: "0.95rem" }}>Enable Action Alerts</h4>
                      <p className="card-subtext" style={{ margin: 0, fontSize: "0.82rem" }}>
                        Get notified only for incomplete planner work, due goals, restored AI credits, and learning topics left unstarted.
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: "10px" }}>
                      <button
                        className="action-btn"
                        disabled={enablingReminders}
                        onClick={handleEnableReminders}
                        style={{ padding: "6px 14px", fontSize: "0.78rem", minHeight: "30px", height: "30px" }}
                        type="button"
                      >
                        {enablingReminders ? "Enabling..." : "Enable"}
                      </button>
                      <button
                        className="secondary-btn"
                        onClick={() => setShowPermissionBanner(false)}
                        style={{ padding: "6px 14px", fontSize: "0.78rem", minHeight: "30px", height: "30px" }}
                        type="button"
                      >
                        Dismiss
                      </button>
                    </div>
                  </article>
                )}

                <Timetable
                  shareAction={!kidsMode && schedule.length > 0 && (
                    <StudyShare className="secondary-btn action-btn schedule-share-btn"
                      item={() => scheduleItem(schedule, scheduleStartDate)} />
                  )}
                  onClearSchedule={onClearSchedule}
                  academicProfile={academicProfile}
                  academicProfileDataId={academicProfileDataId}
                  canManageSchedule={!kidsMode || parentAccessGranted}
                  completed={completed}
                  onAttendExam={!kidsMode ? async () => {
                    try {
                      await onBeforeAttendExam?.();
                      navigate("/exam?section=attend");
                    } catch (error) {
                      toast.error(error.message || "Could not save your progress. Please try again.");
                    }
                  } : undefined}
                  onOpenMemoryReview={handleOpenScheduledMemoryReview}
                  onOpenSubjects={() => navigate("/subjects#subject-library")}
                  onRequestParentAccess={() => navigate("/kids", {
                    state: { parentAccess: "planner", returnTo: "/planner/schedule" },
                  })}
                  onShortcutActionHandled={clearPlannerShortcutAction}
                  schedule={schedule}
                  scheduleStartDate={scheduleStartDate}
                  setCompleted={setCompleted}
                  setSchedule={setSchedule}
                  subjects={subjects}
                  setScheduleStartDate={setScheduleStartDate}
                  shortcutAction={location.state?.plannerShortcutAction || ""}
                />
              </>
            )}

            {plannerView === "worktree" && (
              <WorktreeMapper
                academicProfile={academicProfile}
                completed={completed}
                key={academicProfileDataId || "default-academic-profile"}
                notebooks={memoryNotebooks}
                notebooksFailed={Boolean(memoryNotebooksError)}
                notebooksLoading={memoryNotebooksLoading}
                onOpenNotebook={(notebookId, topicId) => navigate(learningTopicPath(notebookId, topicId))}
                schedule={schedule}
                variant={kidsMode ? "kids" : "default"}
              />
            )}

            {plannerView === "recall" && (
              <PredictiveMemoryReview
                completed={memoryReviewData.completed}
                loadError={memoryNotebooksError}
                loading={memoryNotebooksLoading}
                notebooks={memoryNotebooks}
                onNotebookUpdated={handleMemoryNotebookUpdated}
                schedule={memoryReviewData.schedule}
                scheduleStartDate={scheduleStartDate}
                setCompleted={setRecallCompleted}
                setSchedule={setRecallSchedule}
                standalone
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}

export default PlannerPage;

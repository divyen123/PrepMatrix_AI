import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import WorktreeNodeMenu from "./WorktreeNodeMenu";
import { useCardMenu } from "./useCardMenu";
import StudyShare from "./StudyShare";
import { worktreeItem } from "../utils/studyContent";
import { 
  Maximize2, 
  Minimize2, 
  Plus, 
  Minus,
  Save, 
  Trash2, 
  Lock, 
  Unlock, 
  RotateCcw, 
  Edit2, 
  Check, 
  Download, 
  PlusCircle, 
  Folder,
  ChevronDown,
} from "lucide-react";
import confetti from "canvas-confetti";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import apiClient from "../utils/apiClient";
import { getAcademicProfileExamples } from "../utils/academicProfileExamples";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import { canvasPoint, childPosition, fitWorktree, listenForWorktreeZoom, revealNode, zoomAt } from "../utils/worktreeViewport";
import { sortStartLearningNotebooks } from "../utils/startLearningWorkspace";
import { getNotebookMastery, growNotebookMap, withNotebookMastery } from "../utils/worktreeNotebook";
import { toast, ToastContainer } from "../utils/toast";
import { MASTERY_STATUS_META } from "./LearningMasteryMap.config";
import "./WorktreeNotebook.css";

// Default curated templates
const MOOD_PRESETS = [
  {
    id: "unwind-calm",
    name: "Unwind & Calm Plan",
    description: "Click nodes to mark complete",
    nodes: [
      { id: "root", label: "🧘 Calm Ritual Start", x: 420, y: 40, parentId: null, completed: false, isRoot: true },
      { id: "n1", label: "1. 4 7 8 Breathing", x: 300, y: 160, parentId: "root", completed: false },
      { id: "n2", label: "2. Shoulder Stretch", x: 540, y: 160, parentId: "root", completed: false },
      { id: "n3", label: "3. Warm Hydration", x: 420, y: 280, parentId: "n1", completed: false },
      { id: "n4", label: "🍀 Fully Relaxed!", x: 420, y: 400, parentId: "n3", completed: false }
    ]
  },
  {
    id: "focus-booster",
    name: "Focus Booster Plan",
    description: "Build deep attention channels",
    nodes: [
      { id: "root", label: "⚡ Deep Work Session", x: 420, y: 40, parentId: null, completed: false, isRoot: true },
      { id: "n1", label: "1. Notifications to Zero", x: 300, y: 160, parentId: "root", completed: false },
      { id: "n2", label: "2. 25m Focus Sprint", x: 540, y: 160, parentId: "root", completed: false },
      { id: "n3", label: "3. Quick Stretching", x: 420, y: 280, parentId: "n1", completed: false },
      { id: "n4", label: "🔥 Flow State Achieved!", x: 420, y: 400, parentId: "n3", completed: false }
    ]
  },
  {
    id: "revision-marathon",
    name: "Revision Sprint",
    description: "Structure key concept reviews",
    nodes: [
      { id: "root", label: "📚 Revision Sprint Start", x: 420, y: 40, parentId: null, completed: false, isRoot: true },
      { id: "n1", label: "1. Active Recall Session", x: 300, y: 160, parentId: "root", completed: false },
      { id: "n2", label: "2. Weak Spot Review", x: 540, y: 160, parentId: "root", completed: false },
      { id: "n3", label: "3. Flashcard Drill", x: 420, y: 280, parentId: "n1", completed: false },
      { id: "n4", label: "🎯 Subject Mastered!", x: 420, y: 400, parentId: "n3", completed: false }
    ]
  }
];

const growDelay = (index) => `${Math.min(index * 45, 1200)}ms`;

function defaultView() {
  return window.innerWidth < 768 ? { zoom: 0.65, x: -100, y: 15 } : { zoom: 1, x: 0, y: 0 };
}

function WorktreePrompt({ title, icon, onClose, children, action }) {
  const promptRef = useRef(null);
  useLayoutEffect(() => {
    const prompt = promptRef.current;
    const unlock = acquireDocumentScrollLock();
    prompt.showModal();
    return () => {
      prompt.close();
      unlock();
    };
  }, []);

  return (
    <dialog ref={promptRef} className="worktree-prompt" aria-label={title} aria-modal="true"
      onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="confirm-modal">
        <div className="confirm-modal-icon" aria-hidden="true">{icon}</div>
        <div className="confirm-modal-copy">
          <h2>{title}</h2>
          {children}
        </div>
        <div className="confirm-modal-actions">
          <button className="secondary-btn" onClick={onClose} type="button">Cancel</button>
          {action}
        </div>
      </section>
    </dialog>
  );
}

// Says in words what the colour shows.
function NodeMastery({ mastery }) {
  const { icon: Icon, label } = MASTERY_STATUS_META[mastery.status];
  return (
    <small>
      <Icon aria-hidden="true" size={12} />
      {mastery.total ? `${mastery.count} of ${mastery.total} learned` : label}
      {mastery.due && mastery.status !== "review_due" && " · review due"}
    </small>
  );
}

function NotebookPicker({ activeId, failed, loading, notebooks, onGrow, onOpenNotebook, onSave }) {
  if (!notebooks.length) {
    return (
      <div className="notebook-map-bar">
        <p role="status">
          {loading ? "Loading your notebooks…"
            : failed ? "Your notebooks could not be loaded. Please try again shortly."
              : "Your study notebooks will appear here, ready to grow into maps."}
        </p>
        {!loading && !failed && <button className="secondary-btn" onClick={() => onOpenNotebook()} type="button">Create a notebook</button>}
      </div>
    );
  }
  return (
    <div className="notebook-map-bar">
      <p>Pick a notebook to grow its map. Colours show how well you know each topic.</p>
      {activeId && <button className="secondary-btn" onClick={onSave} type="button"><Save size={16} />Save map</button>}
      <div className="notebook-map-list">
        {notebooks.map(({ notebook, mastery }) => (
          <button aria-pressed={notebook.id === activeId} className={`preset-selector-card ${notebook.id === activeId ? "active" : ""}`}
            key={notebook.id} onClick={() => onGrow(notebook)} type="button">
            <strong>{notebook.title}</strong>
            <span>{mastery.count} of {mastery.total} topics learned</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const NO_ITEMS = [];

function WorktreeMapper({
  academicProfile = {}, completed = NO_ITEMS, notebooks = NO_ITEMS, notebooksFailed = false, notebooksLoading = false,
  onOpenNotebook, schedule = NO_ITEMS, variant = "default",
}) {
  const curriculumExamples = useMemo(
    () => getAcademicProfileExamples(academicProfile),
    [academicProfile]
  );
  const [activeTab, setActiveTab] = useState("presets"); // "presets" | "builder" | "notebook"
  const [activePresetId, setActivePresetId] = useState("unwind-calm");
  const [nodes, setNodes] = useState(MOOD_PRESETS[0].nodes);
  const shownNodes = useMemo(() => withNotebookMastery(nodes, notebooks, { completed, schedule }), [nodes, notebooks, completed, schedule]);
  const growable = useMemo(() => (activeTab !== "notebook" ? [] : sortStartLearningNotebooks(notebooks)
    .map((notebook) => ({ notebook, mastery: getNotebookMastery(notebook, { completed, schedule })[""] }))
    .filter(({ mastery }) => mastery)), [activeTab, completed, notebooks, schedule]);
  const mapNotebook = nodes.find((node) => node.isRoot)?.notebook;
  const [growing, setGrowing] = useState(false);
  const [worktreeName, setWorktreeName] = useState("My Worktree Mind Map");
  const [savedWorktrees, setSavedWorktrees] = useState([]);
  const [activeWorktreeId, setActiveWorktreeId] = useState(null);

  // Form states for builder
  const [newNodeLabel, setNewNodeLabel] = useState("");
  const [newNodeParentId, setNewNodeParentId] = useState("");
  const [parentSearch, setParentSearch] = useState("");
  const [parentDropdownOpen, setParentDropdownOpen] = useState(false);

  // Viewport zoom & pan
  const [inlineView, setInlineView] = useState({ zoom: 1, x: 0, y: 0 });
  const [fittedView, setFittedView] = useState(inlineView);
  const [fullView, setFullView] = useState(null);
  const [isLocked, setIsLocked] = useState(false);
  const [inlineHeight, setInlineHeight] = useState(null);
  const isFullscreen = inlineHeight !== null;
  const view = isFullscreen ? fullView ?? fittedView : inlineView;
  const setView = isFullscreen ? setFullView : setInlineView;
  const isFullscreenRef = useRef(false);
  const worktreeRef = useRef(null);
  const fullscreenRef = useRef(null);
  const fullscreenToggleRef = useRef(null);

  // Interaction states
  const drag = useRef(null);
  const didDrag = useRef(false);
  const addedNodeId = useRef(null);
  const fitPending = useRef(false);
  const { anchor: nodeMenu, open: openNodeMenu, close: closeNodeMenu } = useCardMenu();
  const menuNode = nodeMenu && shownNodes.find(node => node.id === nodeMenu.itemId);
  const [renamingNode, setRenamingNode] = useState(null);
  const [editingText, setEditingText] = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const deletePromptRef = useRef(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  
  const containerRef = useRef(null);
  const parentDropdownRef = useRef(null);

  // Toast helper — routes to fullscreen container when in fullscreen mode
  const showToast = useCallback((type, msg, opts = {}) => {
    const options = isFullscreenRef.current
      ? { ...opts, containerId: "worktree-fs-toast" }
      : opts;
    toast[type](msg, options);
  }, []);

  // Close parent dropdown when clicking outside
  useEffect(() => {
    if (!parentDropdownOpen) return undefined;
    const handler = (e) => {
      if (parentDropdownRef.current && !parentDropdownRef.current.contains(e.target)) {
        setParentDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [parentDropdownOpen]);

  // Load saved history
  const loadHistory = async () => {
    try {
      const data = await apiClient.get("/api/worktrees");
      if (data?.worktrees) {
        setSavedWorktrees(data.worktrees);
      }
    } catch (err) {
      console.error("Failed to load saved worktrees", err);
    }
  };

  useEffect(() => {
    loadHistory();
    setInlineView(defaultView());
  }, []);

  useLayoutEffect(() => {
    if (!isFullscreen) {
      if (isFullscreenRef.current) fullscreenToggleRef.current?.focus({ preventScroll: true });
      isFullscreenRef.current = false;
      return;
    }

    isFullscreenRef.current = true;
    const dialog = fullscreenRef.current;
    const worktree = worktreeRef.current;
    const unlock = acquireDocumentScrollLock();
    // The modal makes the rest of the app inert, including when native
    // fullscreen isn't allowed. Only its content requests browser fullscreen.
    dialog.showModal();
    fullscreenToggleRef.current.focus({ preventScroll: true });
    const syncFullscreen = () => {
      if (document.fullscreenElement !== worktree) setInlineHeight(null);
    };
    worktree.addEventListener("fullscreenchange", syncFullscreen);
    if (document.fullscreenEnabled && worktree.requestFullscreen && !document.fullscreenElement) {
      worktree.requestFullscreen().catch(() => {
        // Keep the edge-to-edge dialog if the browser denies the request.
      });
    }
    return () => {
      worktree.removeEventListener("fullscreenchange", syncFullscreen);
      if (document.fullscreenElement === worktree) document.exitFullscreen().catch(() => {});
      dialog.close();
      unlock();
    };
  }, [isFullscreen]);

  // Fit on entry and on resize until the user takes control of the view.
  // Keep the inline view separate so exiting returns to the previous spot.
  const autoFit = isFullscreen && fullView === null;
  useLayoutEffect(() => {
    if (!autoFit) return;
    const canvas = containerRef.current;
    const fit = () => setFittedView(fitWorktree(canvas));
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(canvas);
    return () => resize.disconnect();
  }, [autoFit, nodes]);

  useLayoutEffect(() => {
    if (addedNodeId.current === null) return;
    const id = addedNodeId.current;
    addedNodeId.current = null;
    if (autoFit || isLocked) return;
    const canvas = containerRef.current;
    const added = [...canvas.querySelectorAll(".worktree-node")].find(node => node.dataset.nodeId === id);
    if (added) setView(revealNode(view, canvas, added));
  }, [autoFit, isLocked, nodes, setView, view]);

  // A notebook's map can be much larger than a preset, so it opens showing all of it.
  useLayoutEffect(() => {
    if (!fitPending.current || isFullscreen) return;
    fitPending.current = false;
    setInlineView(fitWorktree(containerRef.current));
  }, [isFullscreen, nodes]);

  useEffect(() => {
    if (!growing) return undefined;
    const timer = setTimeout(() => setGrowing(false), 1800);
    return () => clearTimeout(timer);
  }, [growing]);

  const zoomMap = useCallback((delta, point) => {
    closeNodeMenu(false);
    setView(current => zoomAt(current ?? fittedView, delta, point));
  }, [setView, fittedView, closeNodeMenu]);

  // Both elements are remounted when moving into or out of the portal.
  useLayoutEffect(() => listenForWorktreeZoom(
    worktreeRef.current, containerRef.current, isLocked ? null : zoomMap,
  ), [isFullscreen, isLocked, zoomMap]);

  const resetMapView = (nextView = defaultView()) => {
    setInlineView(nextView);
    setFullView(null);
    setParentSearch("");
  };

  useEffect(() => {
    setNewNodeParentId(current => nodes.some(node => node.id === current) ? current : nodes[0]?.id ?? "");
  }, [nodes]);

  const startDrag = (event) => {
    if (event.type === "mousedown" && event.button !== 0) return;
    didDrag.current = false;
    if (isLocked || event.target.closest("button")) return;
    if (event.touches?.length === 2) {
      const [a, b] = event.touches;
      drag.current = { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
      return;
    }
    const nodeId = event.target.closest(".worktree-node")?.dataset.nodeId;
    const node = nodeId && nodes.find(item => String(item.id) === nodeId);
    if (node && event.detail === 2) {
      handleStartRename(node);
      return;
    }
    const point = canvasPoint(containerRef.current, event.touches?.[0] ?? event);
    drag.current = { point, node, view };
  };

  const moveDrag = (event) => {
    const start = drag.current;
    if (!start || isLocked) return;
    if (start.distance && event.touches?.length === 2) {
      didDrag.current = true;
      const [a, b] = event.touches;
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const center = canvasPoint(containerRef.current, {
        clientX: (a.clientX + b.clientX) / 2,
        clientY: (a.clientY + b.clientY) / 2,
      });
      const ratio = distance / start.distance;
      setView(current => {
        const previous = current ?? fittedView;
        return zoomAt(previous, previous.zoom * (ratio - 1), center);
      });
      start.distance = distance;
      return;
    }
    if (!start.point) return;
    const point = canvasPoint(containerRef.current, event.touches?.[0] ?? event);
    const dx = point.x - start.point.x;
    const dy = point.y - start.point.y;
    if (!didDrag.current && Math.hypot(dx, dy) < 4) return;
    didDrag.current = true;
    if (start.node) {
      if (autoFit) setFullView(view);
      const x = Math.round(start.node.x + dx / view.zoom);
      const y = Math.round(start.node.y + dy / view.zoom);
      setNodes(current => current.map(node => node.id === start.node.id ? { ...node, x, y } : node));
    } else {
      setView({ ...start.view, x: start.view.x + dx, y: start.view.y + dy });
    }
  };

  const endDrag = () => { drag.current = null; };
  const handleZoomChange = delta => zoomMap(delta, canvasPoint(containerRef.current));

  const nodeMenuProps = node => ({
    tabIndex: 0,
    "aria-haspopup": "menu",
    "aria-expanded": menuNode?.id === node.id,
    onPointerDown: () => {
      if (menuNode?.id === node.id) closeNodeMenu(false);
    },
    onContextMenu: event => {
      endDrag();
      didDrag.current = true;
      openNodeMenu(event, node.id);
    },
    onKeyDown: event => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")
        || event.key === "Enter" || event.key === " ") openNodeMenu(event, node.id);
    },
  });

  // Preset trigger
  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setNodes(preset.nodes);
    setWorktreeName(preset.name);
    setActiveWorktreeId(null);
    resetMapView();
  };

  const handleGrowNotebook = (notebook) => {
    const canvas = containerRef.current;
    setNodes(growNotebookMap(notebook, { width: canvas.clientWidth - 48, height: canvas.clientHeight - 84 }));
    setWorktreeName(notebook.title);
    setActiveWorktreeId(null);
    setActivePresetId(null);
    resetMapView();
    fitPending.current = true;
    setGrowing(true);
  };

  const addNode = (label, parentId) => {
    const parent = nodes.find(node => node.id === parentId);
    const newNode = {
      id: `node_${Date.now()}`,
      label,
      ...(parent ? childPosition(containerRef.current, parent) : { x: window.innerWidth < 768 ? 140 : 300, y: 100 }),
      parentId: parent?.id ?? null,
      completed: false
    };
    addedNodeId.current = newNode.id;
    setNodes((prev) => [...prev, newNode]);
    showToast("success", `Node "${newNode.label}" added!`);
  };

  const handleAddNode = event => {
    event.preventDefault();
    if (!newNodeLabel.trim()) {
      showToast("warning", "Please enter a node label");
      return;
    }
    addNode(newNodeLabel.trim(), newNodeParentId);
    setNewNodeLabel("");
  };

  const handleToggleNodeCompleted = nodeId => {
    if (nodes.some(node => node.id === nodeId && !node.completed)) {
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.8 } });
    }
    setNodes(current => current.map(node =>
      node.id === nodeId ? { ...node, completed: !node.completed } : node));
  };

  // Rename node modal triggers
  const handleStartRename = (node) => {
    setRenamingNode(node);
    setEditingText(node.label);
  };

  const renameNode = (nodeId, label) => {
    setNodes(current => current.map(node => node.id === nodeId ? { ...node, label } : node));
  };

  const handleSaveRename = () => {
    if (renamingNode && editingText.trim()) renameNode(renamingNode.id, editingText.trim());
    setRenamingNode(null);
  };

  // Delete node from custom list
  const handleDeleteNode = (nodeId) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node || node.isRoot) return;
    // Set child nodes parent references to this node's parent to avoid orphan subtrees
    const parentId = node.parentId ?? null;
    setNodes((prev) =>
      prev
        .filter((n) => n.id !== nodeId)
        .map((n) => (n.parentId === nodeId ? { ...n, parentId } : n))
    );
  };

  // Create clean slate Custom map
  const handleCreateNew = () => {
    const isMobile = window.innerWidth < 768;
    setNodes([
      { id: "root", label: "🎯 Custom Mind Map", x: isMobile ? 200 : 420, y: 50, parentId: null, completed: false, isRoot: true }
    ]);
    setWorktreeName("New Custom Mind Map");
    setActiveWorktreeId(null);
    resetMapView(isMobile ? { zoom: 0.65, x: -50, y: 15 } : defaultView());
    showToast("info", "Created new custom plan");
  };

  // Save/Update Worktree in database
  const handleSaveWorktree = async () => {
    if (!worktreeName.trim()) {
      showToast("warning", "Please specify a name for the Mind Map");
      return;
    }

    try {
      if (activeWorktreeId) {
        await apiClient.put(`/api/worktrees/${activeWorktreeId}`, {
          name: worktreeName.trim(),
          nodes: shownNodes
        });
        showToast("success", "Mind Map updated successfully!");
      } else {
        const res = await apiClient.post("/api/worktrees", {
          name: worktreeName.trim(),
          nodes: shownNodes
        });
        if (res?.id) {
          setActiveWorktreeId(res.id);
          showToast("success", "Mind Map saved successfully!");
        }
      }
      loadHistory();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save mind map";
      showToast("error", msg);
      console.error("Save worktree error:", err);
    }
  };

  // Load from history
  const handleLoadWorktree = (wt) => {
    setNodes(wt.nodes);
    setWorktreeName(wt.name);
    setActiveWorktreeId(wt.id);
    setActiveTab("builder");
    resetMapView();
    fitPending.current = wt.nodes.some((node) => node.notebook);
    showToast("success", `Loaded "${wt.name}"`);
  };

  // Delete from history list
  const handleDeleteHistory = (e, wtId) => {
    e.stopPropagation();
    setDeleteConfirmId(wtId);
  };

  useEffect(() => {
    if (deleteConfirmId === null || deletingId !== null) return;
    const dismiss = event => {
      if (!deletePromptRef.current?.contains(event.target)) setDeleteConfirmId(null);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [deleteConfirmId, deletingId]);

  const cancelDelete = () => {
    const card = deletePromptRef.current?.parentElement;
    setDeleteConfirmId(null);
    requestAnimationFrame(() => card?.querySelector(".delete-history-btn")?.focus({ preventScroll: true }));
  };

  const confirmDeleteHistory = async () => {
    if (deletingId !== null || deleteConfirmId === null) return;
    const wtId = deleteConfirmId;
    setDeletingId(wtId);
    try {
      await apiClient.delete(`/api/worktrees/${wtId}`);
      setSavedWorktrees(current => current.filter(item => item.id !== wtId));
      setActiveWorktreeId(current => current === wtId ? null : current);
      showToast("success", "Mind Map deleted");
      setDeleteConfirmId(null);
    } catch (err) {
      showToast("error", "Could not delete this map. Please try again.");
      console.error(err);
      cancelDelete();
    } finally {
      setDeletingId(null);
    }
  };

  // Reset Zoom & Pan
  const handleResetViewport = () => {
    setView(isFullscreen ? null : mapNotebook ? fitWorktree(containerRef.current) : defaultView());
  };

  // Export mind map as PDF
  const handleExportPDF = async () => {
    const container = containerRef.current;
    if (!container) return;
    showToast("info", "Preparing PDF download...");

    try {
      const padding = 80;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      nodes.forEach((n) => {
        if (n.x < minX) minX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.x > maxX) maxX = n.x;
        if (n.y > maxY) maxY = n.y;
      });
      const treeWidth = maxX - minX + 250 + padding * 2;
      const treeHeight = maxY - minY + 80 + padding * 2;

      const canvas = await html2canvas(container, {
        useCORS: true,
        backgroundColor: getComputedStyle(container).backgroundColor || "#0b0f19",
        scale: 2,
        width: treeWidth,
        height: treeHeight,
        // Resize only the export copy. Changing the live canvas would
        // trigger fullscreen fitting and discard the current zoom and pan.
        onclone: (doc, copy) => {
          doc.body.style.zoom = "1";
          Object.assign(copy.style, {
            width: `${treeWidth}px`, height: `${treeHeight}px`, flex: "none", overflow: "visible",
          });
          copy.querySelector(".canvas-zoom-controls").remove();
          copy.querySelector(".worktree-canvas-viewport").style.transform =
            `translate(${padding - minX}px, ${padding - minY}px)`;
        },
      });

      const imgData = canvas.toDataURL("image/png");
      const isLandscape = treeWidth > treeHeight;
      const pdf = new jsPDF(isLandscape ? "l" : "p", "mm", "a4");
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      
      const ratio = Math.min(pageW / treeWidth, pageH / treeHeight);
      const imgW = treeWidth * ratio;
      const imgH = treeHeight * ratio;
      const offsetX = (pageW - imgW) / 2;
      const offsetY = (pageH - imgH) / 2;

      pdf.addImage(imgData, "PNG", offsetX, offsetY, imgW, imgH);
      pdf.save(`${worktreeName.replace(/\s+/g, "_")}.pdf`);
      showToast("success", "PDF exported successfully!");
    } catch (err) {
      showToast("error", "Failed to export PDF");
      console.error(err);
    }
  };

  const history = (
    <div className="saved-history-scroll">
      {savedWorktrees.map(wt => (
        <div key={wt.id} className={`history-card ${activeWorktreeId === wt.id ? "active" : ""}`}>
          {deleteConfirmId === wt.id ? (
            <div className="history-delete-prompt" role="dialog" aria-label={`Delete ${wt.name} permanently?`}
              ref={deletePromptRef}
              onKeyDown={event => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                if (deletingId === null) cancelDelete();
              }}>
              <strong title={wt.name}>Delete “{wt.name}”?</strong>
              <div>
                <button autoFocus type="button" onClick={cancelDelete} disabled={deletingId !== null}>Cancel</button>
                <button className="history-confirm-delete" type="button" onClick={confirmDeleteHistory}
                  disabled={deletingId !== null}>{deletingId === wt.id ? "Deleting…" : "Delete"}</button>
              </div>
            </div>
          ) : (
            <>
              <button className="history-load-btn" type="button" onClick={() => handleLoadWorktree(wt)}>
                <strong>{wt.name}</strong>
                <span>{wt.nodes.length} nodes</span>
                <span className="date-stamp">Modified: {new Date(wt.updatedAt).toLocaleDateString()}</span>
              </button>
              <button
                aria-label={`Delete ${wt.name} from saved history`}
                aria-haspopup="dialog"
                className="delete-history-btn"
                onClick={(e) => handleDeleteHistory(e, wt.id)}
                disabled={deletingId !== null}
                title="Delete Mind Map"
                type="button"
              >
                <Trash2 aria-hidden="true" size={14} />
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );

  const content = (
    <div ref={worktreeRef}
      className={`worktree-container ${isFullscreen ? "fullscreen-modal-mode" : "card"} worktree-variant--${variant}`}>
      {/* Scoped toast container for fullscreen mode */}
      {isFullscreen && (
        <ToastContainer
          containerId="worktree-fs-toast"
          position="bottom-right"
          autoClose={2200}
          closeOnClick
          draggable
          limit={3}
          newestOnTop
          pauseOnFocusLoss={false}
          toastClassName="prepmatrix-toast"
          style={{ zIndex: 99999, position: "absolute", top: "auto", right: "18px", bottom: "18px", left: "auto", transform: "none", width: "min(360px, calc(100% - 36px))" }}
        />
      )}
      {/* Header bar */}
      <div className="worktree-header">
        <div className="worktree-title-block">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Folder size={18} className="theme-accent-color" />
            <input 
              className="worktree-name-input"
              value={worktreeName}
              onChange={(e) => setWorktreeName(e.target.value)}
              placeholder="Name your mind map..."
              aria-label="Mind Map Name"
            />
          </div>
          <span className="worktree-subtitle">Right-click for actions • Double-click to rename • Drag to arrange</span>
        </div>

        {/* Tab triggers & action buttons */}
        <div className="worktree-controls">
          <div className="tab-pill-group">
            <button 
              className={activeTab === "presets" ? "tab-pill active" : "tab-pill"}
              onClick={() => setActiveTab("presets")}
            >
              Mood Presets
            </button>
            <button 
              className={activeTab === "builder" ? "tab-pill active" : "tab-pill"}
              onClick={() => setActiveTab("builder")}
            >
              Custom Builder
            </button>
            {variant !== "kids" && (
              <button
                className={activeTab === "notebook" ? "tab-pill active" : "tab-pill"}
                onClick={() => setActiveTab("notebook")}
              >
                From Notebook
              </button>
            )}
          </div>

          <button className="secondary-btn worktree-icon-btn" onClick={() => setShowResetConfirm(true)} title="Reset zoom/pan">
            <RotateCcw size={16} />
          </button>
          
          <button
            aria-label="Export worktree as PDF"
            className="secondary-btn worktree-icon-btn"
            onClick={handleExportPDF}
            title="Export as PDF"
            type="button"
          >
            <Download aria-hidden="true" size={16} />
          </button>

          <button className="secondary-btn worktree-icon-btn" type="button" ref={fullscreenToggleRef}
            aria-label={isFullscreen ? "Exit Worktree fullscreen" : "Open Worktree fullscreen"}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            onClick={() => {
              setFullView(null);
              setInlineHeight(isFullscreen ? null : worktreeRef.current.offsetHeight);
            }}>
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>

      {/* Editor Panel for Custom Builder */}
      {activeTab === "builder" && (
        <div className="builder-controls-panel">
          <form className="builder-form" onSubmit={handleAddNode}>
            <div className="field-stack">
              <span>Node Label</span>
              <input 
                type="text" 
                value={newNodeLabel} 
                onChange={(e) => setNewNodeLabel(e.target.value)}
                placeholder={curriculumExamples.worktreeNodePlaceholder}
              />
            </div>
            <div className="field-stack" style={{ position: "relative" }} ref={parentDropdownRef}>
              <span>Link From (Parent)</span>
                <input
                  type="text"
                  className={`worktree-parent-search-input${newNodeParentId && !parentSearch ? " has-selection" : ""}`}
                  placeholder="Search parent node..."
                  value={
                    // When a node is selected and user hasn't started typing, show its name
                    newNodeParentId && !parentSearch
                      ? (nodes.find(n => n.id === newNodeParentId)?.label || "")
                      : parentSearch
                  }
                  onChange={(e) => {
                    setParentSearch(e.target.value);
                    // If user starts typing, clear the selection display
                    if (newNodeParentId) setNewNodeParentId("");
                    setParentDropdownOpen(true);
                  }}
                  onFocus={() => {
                    // On focus, if a node is selected, clear the display so user can search fresh
                    if (newNodeParentId) {
                      setParentSearch("");
                    }
                    setParentDropdownOpen(true);
                  }}
                  onBlur={() => {
                    // On blur, restore the selected node name if nothing new was typed
                    if (!parentSearch) setParentDropdownOpen(false);
                  }}
                />
              {parentDropdownOpen && (
                <div className="worktree-parent-dropdown">
                  {nodes
                    .filter(n => n.label.toLowerCase().includes(parentSearch.toLowerCase()))
                    .map(node => (
                      <div
                        key={node.id}
                        className={`parent-dropdown-item${newNodeParentId === node.id ? " selected" : ""}`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setNewNodeParentId(node.id);
                          setParentSearch("");
                          setParentDropdownOpen(false);
                        }}
                      >
                        <span className="parent-item-label">{node.label}</span>
                        {node.isRoot && <span className="parent-item-badge">root</span>}
                      </div>
                    ))
                  }
                  {nodes.filter(n => n.label.toLowerCase().includes(parentSearch.toLowerCase())).length === 0 && (
                    <div className="parent-dropdown-empty">No nodes match</div>
                  )}
                </div>
              )}
            </div>
            
            <div className="builder-btn-group">
              <button className="action-btn" type="submit">
                <PlusCircle size={16} />
                <span className="btn-text">Add Node</span>
              </button>
              
              {variant !== "kids" && <StudyShare label="Share map" item={() => worktreeItem(worktreeName, nodes)}/>}
              <button className="secondary-btn" onClick={handleSaveWorktree} type="button">
                <Save size={16} />
                <span className="btn-text">Save Plan</span>
              </button>

              <button className="secondary-btn" onClick={handleCreateNew} type="button">
                <Plus size={16} />
                <span className="btn-text">New Slate</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preset selector bar in Presets tab */}
      {activeTab === "presets" && (
        <div className="presets-select-bar">
          {MOOD_PRESETS.map((preset) => (
            <button 
              key={preset.id}
              className={`preset-selector-card ${activePresetId === preset.id ? "active" : ""}`}
              onClick={() => handleSelectPreset(preset)}
            >
              <strong>{preset.name}</strong>
              <span>{preset.description}</span>
            </button>
          ))}
        </div>
      )}

      {activeTab === "notebook" && (
        <NotebookPicker activeId={mapNotebook?.id} failed={notebooksFailed} loading={notebooksLoading} notebooks={growable}
          onGrow={handleGrowNotebook} onOpenNotebook={onOpenNotebook} onSave={handleSaveWorktree} />
      )}

      {/* Canvas Viewport */}
      <div 
        ref={containerRef}
        className="worktree-canvas-container"
        onMouseDown={startDrag}
        onMouseMove={moveDrag}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onTouchStart={startDrag}
        onTouchMove={moveDrag}
        onTouchEnd={endDrag}
        onTouchCancel={endDrag}
      >
        {/* Canvas background grid */}
        <div className="canvas-grid-overlay" />

        {/* Viewport controls (absolute-positioned) */}
        <div className="canvas-zoom-controls">
          <button className="control-btn" onClick={() => handleZoomChange(0.1)} title="Zoom In">
            <Plus size={14} />
          </button>
          <button className="control-btn" onClick={() => handleZoomChange(-0.1)} title="Zoom Out">
            <Minus size={14} />
          </button>
          <button className="control-btn" onClick={() => setIsLocked(!isLocked)} title={isLocked ? "Unlock Viewport" : "Lock Viewport"}>
            {isLocked ? <Lock size={14} /> : <Unlock size={14} />}
          </button>
        </div>

        {/* Dynamic Zoom & Pan Transform Canvas */}
        <div 
          className={`worktree-canvas-viewport${growing ? " is-growing" : ""}`}
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            transformOrigin: "0 0",
            width: "2000px",
            height: "2000px",
            position: "absolute",
            top: 0,
            left: 0
          }}
        >
          {/* SVG Connector lines */}
          <svg 
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              overflow: "visible",
              pointerEvents: "none",
              zIndex: 1
            }}
          >
            {/* SVG Markers for connector arrows */}
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="28" // Adjust to sit just outside node card border
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(var(--accent-rgb), 0.75)" />
              </marker>
              <marker
                id="arrow-completed"
                viewBox="0 0 10 10"
                refX="28"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
              </marker>
            </defs>

            {shownNodes.map((node, index) => {
              if (!node.parentId) return null;
              // Topics in one column hang from each other, though all of them belong to the chapter.
              const parent = (node.stemId && shownNodes.find((n) => n.id === node.stemId)) || shownNodes.find((n) => n.id === node.parentId);
              if (!parent) return null;

              // Node dimensions center calculation (approx node pill width is 180px, height is 44px)
              const startX = parent.x + 90;
              const startY = parent.y + 22;
              const endX = node.x + 90;
              const endY = node.y + 22;

              // Bezier control coordinates for curved flow lines
              const controlY1 = startY + 50;
              const controlY2 = endY - 50;

              const isCompletedEdge = parent.completed && node.completed;

              return (
                <path
                  key={`edge-${node.id}`}
                  d={`M ${startX} ${startY} C ${startX} ${controlY1}, ${endX} ${controlY2}, ${endX} ${endY}`}
                  stroke={isCompletedEdge ? "#10b981" : "rgba(var(--accent-rgb), 0.28)"}
                  strokeWidth="2"
                  strokeDasharray={isCompletedEdge ? "0" : "4 3"}
                  style={growing ? { animationDelay: growDelay(index) } : undefined}
                  fill="none"
                  markerEnd={isCompletedEdge ? "url(#arrow-completed)" : "url(#arrow)"}
                />
              );
            })}
          </svg>

          {/* Active Nodes Cards */}
          {shownNodes.map((node, index) => {
            const isCompleted = node.completed;
            const isRoot = node.isRoot;

            return (
              <div
                key={node.id}
                className={`worktree-node ${isRoot ? "root-node" : ""} ${isCompleted ? "completed" : ""} ${node.mastery ? `has-mastery is-${node.mastery.status}` : ""}`}
                style={{
                  left: `${node.x}px`,
                  top: `${node.y}px`,
                  animationDelay: growing ? growDelay(index) : undefined
                }}
                data-node-id={node.id}
                role="button"
                aria-pressed={node.notebook ? undefined : node.completed}
                {...nodeMenuProps(node)}
                onClick={event => {
                  if (didDrag.current) return;
                  // A notebook card is completed by studying it, so a click offers to open it instead.
                  if (node.notebook) openNodeMenu(event, node.id);
                  else handleToggleNodeCompleted(node.id);
                }}
                title={node.notebook ? node.label : "Right-click for actions • Click to complete • Double-click to rename • Drag to move"}
              >
                {node.completed && !node.mastery && <Check size={14} className="node-check-icon" />}
                
                <span>{node.label}</span>
                {node.mastery && <NodeMastery mastery={node.mastery} />}
              </div>
            );
          })}
        </div>
      </div>

      {menuNode && (
        <WorktreeNodeMenu key={menuNode.id} node={menuNode} anchor={nodeMenu} onClose={closeNodeMenu}
          onRename={renameNode} onAddChild={addNode} onToggle={handleToggleNodeCompleted} onDelete={handleDeleteNode}
          onOpenNotebook={onOpenNotebook} />
      )}

      {savedWorktrees.length > 0 && (isFullscreen ? (
        <details className="saved-history-section">
          <summary>Saved history ({savedWorktrees.length}) <ChevronDown size={15} /></summary>
          {history}
        </details>
      ) : (
        <div className="saved-history-section">
          <h4>Saved history</h4>
          {history}
        </div>
      ))}

      {renamingNode && (
        <WorktreePrompt title="Rename Node" icon={<Edit2 size={20} />} onClose={() => setRenamingNode(null)}
          action={<button className="action-btn" onClick={handleSaveRename} type="button">Save</button>}>
          <input
            aria-label="Node name"
            autoFocus
            type="text"
            className="text-input"
            value={editingText}
            onChange={event => setEditingText(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") handleSaveRename(); }}
          />
        </WorktreePrompt>
      )}

      {showResetConfirm && (
        <WorktreePrompt title="Reset Plan View?" icon={<RotateCcw size={20} />} onClose={() => setShowResetConfirm(false)}
          action={<button className="action-btn reset-view-confirm-btn" type="button"
            onClick={() => { handleResetViewport(); setShowResetConfirm(false); }}>Reset</button>}>
          <p>This will reset the canvas zoom and pan position.</p>
        </WorktreePrompt>
      )}
    </div>
  );

  if (!isFullscreen) return content;

  // Keep the inline space so the document can't jump when the map moves.
  return (
    <>
      <div aria-hidden="true" style={{ height: inlineHeight }} />
      {createPortal(
        <dialog ref={fullscreenRef} className="worktree-fullscreen" aria-label="Worktree fullscreen"
          aria-modal="true" onCancel={event => {
            if (event.target === event.currentTarget) setInlineHeight(null);
          }}>
          {content}
        </dialog>,
        document.body,
      )}
    </>
  );
}

export default WorktreeMapper;

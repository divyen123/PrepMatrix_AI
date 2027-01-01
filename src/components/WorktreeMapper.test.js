import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const componentSource = readFileSync(new URL("./WorktreeMapper.jsx", import.meta.url), "utf8");
const menuSource = readFileSync(new URL("./WorktreeNodeMenu.jsx", import.meta.url), "utf8");
const stylesheet = readFileSync(new URL("../App.css", import.meta.url), "utf8");

test("map nodes open actions for the chosen node", () => {
  assert.match(componentSource, /data-node-id=\{node\.id\}[\s\S]*?\{\.\.\.nodeMenuProps\(node\)\}/u);
  assert.match(componentSource, /onContextMenu: event => \{[^}]*openNodeMenu\(event, node\.id\)/u);
  assert.match(componentSource, /event\.type === "mousedown" && event\.button !== 0/u);
  assert.match(menuSource, /portalTarget=\{anchor\.trigger\.closest\("\.fullscreen-modal-mode"\)\}/u);
  assert.match(menuSource, /onAddChild\(label, node\.id\)/u);
  assert.match(menuSource, /onRename\(node\.id, label\)/u);
  assert.match(menuSource, /onToggle\(node\.id\)[\s\S]*?node\.completed \? "Mark as incomplete" : "Mark as completed"/u);
  assert.match(menuSource, /disabled=\{node\.isRoot\}[\s\S]*?onDelete\(node\.id\)/u);
});

test("notebook cards are completed by studying them, and Kids maps have no notebook tab", () => {
  assert.match(componentSource, /if \(node\.notebook\) openNodeMenu\(event, node\.id\);\s*else handleToggleNodeCompleted\(node\.id\);/u);
  assert.match(componentSource, /variant !== "kids" && \([^)]*activeTab === "notebook"/u);
  assert.match(menuSource, /onOpenNotebook\(node\.notebook\.id, node\.notebook\.topicId\)[\s\S]*?Open in notebook/u);
  assert.match(menuSource, /!node\.notebook && \([\s\S]*?onToggle\(node\.id\)/u);
});

test("saved Worktree cards expose an accessible delete-only icon", () => {
  assert.match(
    componentSource,
    /aria-label=\{`Delete \$\{wt\.name\} from saved history`\}[\s\S]*?className="delete-history-btn"[\s\S]*?onClick=\{\(e\) => handleDeleteHistory\(e, wt\.id\)\}[\s\S]*?type="button"[\s\S]*?<Trash2 aria-hidden="true" size=\{14\} \/>/u,
  );
  assert.match(componentSource, /const handleDeleteHistory = \(e, wtId\) => \{[\s\S]*?e\.stopPropagation\(\);[\s\S]*?setDeleteConfirmId\(wtId\);/u);
});

test("confirming deletion stays in the selected history card and offers cancellation first", () => {
  const history = componentSource.slice(componentSource.indexOf("const history = ("), componentSource.indexOf("const content = ("));
  assert.match(history, /deleteConfirmId === wt\.id[\s\S]*?className="history-delete-prompt" role="dialog"/u);
  assert.match(history, /autoFocus[^>]+onClick=\{cancelDelete\}[^>]+>Cancel[\s\S]*?onClick=\{confirmDeleteHistory\}/u);
  assert.doesNotMatch(history, /createPortal|confirm-modal-backdrop/u);
});

test("fullscreen isolates the document and keeps the canvas flexible", () => {
  assert.match(componentSource, /acquireDocumentScrollLock\(\)[\s\S]*?dialog\.showModal\(\)[\s\S]*?worktree\.requestFullscreen\(\)[\s\S]*?unlock\(\)/u);
  assert.match(componentSource, /addEventListener\("fullscreenchange", syncFullscreen\)/u);
  assert.match(componentSource, /removeEventListener\("fullscreenchange", syncFullscreen\)/u);
  assert.match(stylesheet, /dialog\.worktree-fullscreen \{[^}]*inset: 0;[^}]*width: 100%;[^}]*height: 100%;[^}]*overscroll-behavior: none;/u);
  assert.match(stylesheet, /\.fullscreen-modal-mode \.worktree-canvas-container \{[^}]*flex: 1 /u);
  assert.doesNotMatch(stylesheet, /\.fullscreen-modal-mode \.worktree-canvas-container \{[^}]*min-height: 800px/u);
});

test("Custom Builder keeps the node form without a duplicate row of node badges", () => {
  assert.match(componentSource, /className="builder-form" onSubmit=\{handleAddNode\}/u);
  assert.doesNotMatch(componentSource, /builder-nodes-badges|node-badge/u);
});

test("saved Worktree delete icons have no visible background container", () => {
  const baseRule = stylesheet.match(/body button\.delete-history-btn \{([\s\S]*?)\n\}/u)?.[1] || "";
  const interactionRule = stylesheet.match(
    /body button\.delete-history-btn:hover,[\s\S]*?body button\.delete-history-btn:focus-visible \{([\s\S]*?)\n\}/u,
  )?.[1] || "";

  assert.match(baseRule, /background: transparent !important/u);
  assert.match(baseRule, /border: 0 !important/u);
  assert.match(baseRule, /box-shadow: none !important/u);
  assert.match(baseRule, /width: 28px !important/u);
  assert.match(baseRule, /height: 28px !important/u);
  assert.match(baseRule, /color: color-mix\(in srgb, var\(--danger\) 78%, var\(--text-muted\)\) !important/u);
  assert.match(interactionRule, /background: transparent !important/u);
  assert.match(interactionRule, /color: var\(--danger\) !important/u);
  assert.match(stylesheet, /body button\.delete-history-btn::after \{[\s\S]*?content: none !important/u);
  assert.match(stylesheet, /body button\.delete-history-btn:focus-visible \{[\s\S]*?outline: 2px solid color-mix\(in srgb, var\(--danger\) 48%, transparent\) !important/u);
});

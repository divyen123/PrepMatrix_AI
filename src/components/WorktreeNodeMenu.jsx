import { useState } from "react";
import { BookOpen, Check, CornerDownRight, Edit2, Trash2, Undo2 } from "lucide-react";
import CardMenu from "./CardMenu";
import "./WorktreeNodeMenu.css";

export default function WorktreeNodeMenu({ anchor, node, onClose, onRename, onAddChild, onToggle, onDelete, onOpenNotebook }) {
  const [action, setAction] = useState(null);
  const [value, setValue] = useState("");
  const adding = action === "child";
  const title = adding ? "Add child node" : "Rename node";
  const CompletionIcon = node.completed ? Undo2 : Check;

  function submit(event) {
    event.preventDefault();
    const label = value.trim();
    if (!label) return;
    if (adding) onAddChild(label, node.id);
    else onRename(node.id, label);
    onClose(true);
  }

  return (
    <CardMenu anchor={anchor} onClose={onClose} className="worktree-node-menu"
      portalTarget={anchor.trigger.closest(".fullscreen-modal-mode")}
      label={action ? title : `Actions for ${node.label}`} role={action ? "dialog" : "menu"}>
      {action ? (
        <form onSubmit={submit}>
          <strong>{title}</strong>
          {adding && <span title={node.label}>Under {node.label}</span>}
          <input aria-label={adding ? "Child node label" : "Node name"} placeholder="Node label"
            value={value} onChange={event => setValue(event.target.value)} required />
          <div>
            <button type="button" onClick={() => onClose(true)}>Cancel</button>
            <button type="submit" className="primary-btn" disabled={!value.trim()}>
              {adding ? "Add child" : "Save"}
            </button>
          </div>
        </form>
      ) : (
        <>
          {node.notebook && onOpenNotebook && (
            <button type="button" role="menuitem" onClick={() => onOpenNotebook(node.notebook.id, node.notebook.topicId)}>
              <BookOpen size={16} />Open in notebook
            </button>
          )}
          <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => setAction("child")}>
            <CornerDownRight size={16} />Add child node
          </button>
          <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => {
            setValue(node.label);
            setAction("rename");
          }}>
            <Edit2 size={16} />Rename
          </button>
          {!node.notebook && (
            <button type="button" role="menuitem" onClick={() => {
              onToggle(node.id);
              onClose(true);
            }}>
              <CompletionIcon size={16} />{node.completed ? "Mark as incomplete" : "Mark as completed"}
            </button>
          )}
          <button type="button" role="menuitem" className="is-danger" disabled={node.isRoot}
            title={node.isRoot ? "The root node cannot be deleted" : undefined}
            onClick={() => {
              onDelete(node.id);
              onClose(false);
            }}>
            <Trash2 size={16} />Delete
          </button>
        </>
      )}
    </CardMenu>
  );
}

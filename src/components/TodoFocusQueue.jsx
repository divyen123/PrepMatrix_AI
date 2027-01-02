import { ArrowLeft, Check, ChevronDown, ChevronUp, GripVertical, ListOrdered, Play, X } from "lucide-react";
import "./TodoFocusQueue.css";

export default function TodoFocusQueue({
  queue, tasks, closeButton, onBack, onDrag, onDragEnd, onDrop, onMove, onRemove, onActiveChange, onComplete, dragging,
}) {
  const { active, done } = queue;
  const [current, next] = tasks;

  return (
    <section
      aria-labelledby="todo-focus-heading"
      className={`planner-list-panel todo-focus-panel${dragging && !active ? " is-dragging" : ""}`}
      onDragOver={(event) => { if (dragging && !active) event.preventDefault(); }}
      onDrop={(event) => onDrop(event, tasks.length)}
    >
      <div className="planner-panel-heading">
        <button className="todo-focus-action" type="button" onClick={onBack}><ArrowLeft size={14} /> Goals</button>
        <h3 id="todo-focus-heading" className="planner-panel-label">Focus queue</h3>
        {closeButton}
      </div>
      {active ? (
        <div className="todo-focus-current" aria-live="polite">
          <span>Task {done + 1} of {done + tasks.length}</span>
          <progress max={done + tasks.length} value={done} aria-label="Tasks completed" />
          <h4 key={current.id}>{current.title}</h4>
          <span>{next ? `Up next · ${next.title}` : "Last task in this session"}</span>
          <div>
            <button className="todo-focus-action" type="button" onClick={() => onActiveChange(false)}>Edit queue</button>
            <button className="todo-focus-action is-primary" type="button" onClick={onComplete}>
              <Check size={14} />{next ? "Done & next" : "Complete session"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="todo-focus-list">
            {!tasks.length && (
              <div className="planner-empty-state">
                <ListOrdered size={20} aria-hidden="true" />
                <strong>Build a focus session</strong>
                <span>Drag open tasks here or use the queue button beside each task.</span>
              </div>
            )}
            {tasks.map((task, index) => (
              <div className="todo-focus-row" key={task.id} draggable onDragStart={(event) => onDrag(event, task.id)}
                onDragEnd={onDragEnd} onDrop={(event) => onDrop(event, index)}>
                <GripVertical size={14} aria-hidden="true" />
                <span>{index + 1}. {task.title}</span>
                <button type="button" className="todo-focus-action" aria-label={`Move ${task.title} up`} disabled={index === 0} onClick={() => onMove(task.id, index - 1)}><ChevronUp size={14} /></button>
                <button type="button" className="todo-focus-action" aria-label={`Move ${task.title} down`} disabled={index === tasks.length - 1} onClick={() => onMove(task.id, index + 1)}><ChevronDown size={14} /></button>
                <button type="button" className="todo-focus-action" aria-label={`Remove ${task.title} from queue`} onClick={() => onRemove(task.id)}><X size={14} /></button>
              </div>
            ))}
          </div>
          {tasks.length > 0 && (
            <div className="todo-focus-start">
              <span aria-live="polite">{tasks.length} queued · Drag to reorder</span>
              <button type="button" className="todo-focus-action is-primary" onClick={() => onActiveChange(true)}>
                <Play size={13} />{done ? "Resume" : "Start focus"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

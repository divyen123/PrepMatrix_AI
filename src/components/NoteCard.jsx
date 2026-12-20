import { useState } from "react";
import { Archive, ArchiveRestore, ArrowLeft, CalendarDays, Check, Ellipsis, Folder, Redo2, Trash2 } from "lucide-react";
import CardMenu from "./CardMenu";
import { useCardMenu } from "./useCardMenu";
import "./NoteCard.css";

function NoteActions({
  anchor, close, note, completed, dates, plannerState, canManageSchedule, onRequestAccess,
  onPlan, onCompletion, onArchive, onDelete,
}) {
  const [panel, setPanel] = useState("menu");
  const ArchiveIcon = note.archivedAt ? ArchiveRestore : Archive;
  const CompletionIcon = completed ? Redo2 : Check;
  const label = panel === "dates" ? "Choose a schedule date"
    : panel === "delete" ? "Delete note" : "Actions for " + note.topic;
  const run = action => {
    close(true);
    action();
  };

  return (
    <CardMenu anchor={anchor} onClose={close} className={"note-actions-menu is-" + panel}
      label={label} role={panel === "delete" ? "dialog" : "menu"}>
      {panel === "menu" ? (
        <>
          {!completed && (
            <button type="button" role="menuitem" aria-haspopup="menu"
              onClick={() => canManageSchedule ? setPanel("dates") : run(onRequestAccess)}>
              <CalendarDays size={16} />{plannerState.link ? "Change planner date" : "Add to planner"}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => run(onCompletion)}>
            <CompletionIcon size={16} />{completed ? "Reopen" : "Mark as resolved"}
          </button>
          <button type="button" role="menuitem" onClick={() => run(onArchive)}>
            <ArchiveIcon size={16} />{note.archivedAt ? "Unarchive" : "Archive"}
          </button>
          <button type="button" role="menuitem" className="is-danger" onClick={() => setPanel("delete")}>
            <Trash2 size={16} />Delete
          </button>
        </>
      ) : panel === "delete" ? (
        <>
          <p>Delete “{note.topic}”{note.collaboration?.role === "owner" ? " and stop sharing" : ""}?</p>
          <div>
            <button type="button" onClick={() => close(true)}>Cancel</button>
            <button type="button" className="is-danger" onClick={() => run(onDelete)}>Confirm delete</button>
          </div>
        </>
      ) : (
        <>
          <button type="button" role="menuitem" aria-label="Back to note actions" onClick={() => setPanel("menu")}>
            <ArrowLeft size={16} />Choose date
          </button>
          <div className="note-menu-dates" role="group" aria-label="Schedule dates">
            {dates.map(option => {
              const current = plannerState.dateKey === option.dateKey;
              return (
                <button type="button" role="menuitem" key={option.dateKey}
                  aria-current={current ? "date" : undefined} disabled={option.isPast}
                  onClick={() => run(() => onPlan(option.dateKey))}>
                  <span>{option.label}<small>{option.taskCount} {option.taskCount === 1 ? "task" : "tasks"}</small></span>
                  {current ? <small>Current</small> : option.isPast ? <small>Past</small> : null}
                </button>
              );
            })}
          </div>
          {!dates.some(option => !option.isPast) && (
            <p>{dates.length ? "Create a new schedule to choose a future date." : "Create a schedule first."}</p>
          )}
        </>
      )}
    </CardMenu>
  );
}

export default function NoteCard({
  ref, note, completed, folder, selecting, selected, onToggle, onOpen, ...actions
}) {
  const { anchor, close, cardProps, triggerProps } = useCardMenu();
  const topics = Array.isArray(note.leftTopics) ? note.leftTopics.filter(Boolean) : [];
  const activate = event => {
    if (selecting || event.ctrlKey || event.metaKey || event.shiftKey) onToggle();
    else onOpen();
  };

  return (
    <article className={"note-card" + (completed ? " is-resolved" : "")} ref={ref}
      data-selected={selected || undefined} {...cardProps}>
      <div className="note-card-open" role="button" tabIndex={0}
        aria-controls={selecting ? undefined : "note-details-dialog"}
        aria-haspopup={selecting ? undefined : "dialog"}
        aria-label={selecting ? "Toggle selection for " + note.topic : "Open full note: " + note.topic}
        aria-description={completed ? "Completed" : undefined}
        onClick={activate}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            activate(event);
          }
        }}>
        <div className="note-card-meta">
          {completed && <span className="note-completed">Completed</span>}
          {folder && <span className="note-filed-in" title={folder}><Folder size={13} /><span>{folder}</span></span>}
        </div>
        <p className={"note-card-details" + (!note.details && !topics.length ? " is-empty" : "")}>
          {note.details || topics.join(" · ") || "No extra details added."}
        </p>
        <h4>{note.topic}</h4>
      </div>
      <button type="button" className="note-select" aria-pressed={selected}
        aria-label={"Select " + note.topic} title="Select note" onClick={onToggle}>
        {selected && <Check size={14} />}
      </button>
      <button type="button" className="note-more" aria-label={"Actions for " + note.topic}
        title="Note actions" {...triggerProps}>
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {anchor && <NoteActions anchor={anchor} close={close} note={note} completed={completed} {...actions} />}
    </article>
  );
}

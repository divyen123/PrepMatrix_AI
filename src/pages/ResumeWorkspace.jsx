import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link2, Share2, UserPlus, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../utils/apiClient.js";
import { getMaterialSearchPopoverPosition as getPopoverPosition } from "../utils/materialSearchPopover.js";
import { connectSharedResume } from "../utils/resumeSync.js";
import ResumeBuilderPage from "./ResumeBuilderPage.jsx";

const documentUrl = (id) => "/resume-builder?shared=" + encodeURIComponent(id);

function SharePopover({ title, children, buttonRef }) {
  const id = useId();
  const localRef = useRef(null);
  const triggerRef = buttonRef || localRef;
  const popupRef = useRef(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const popup = popupRef.current;
    const trigger = triggerRef.current;
    const viewport = window.visualViewport;
    const position = () => {
      const anchor = trigger.getBoundingClientRect();
      if (!anchor.width || anchor.bottom < 0 || anchor.top > window.innerHeight) {
        popup.hidePopover();
        return;
      }
      const { width, height } = popup.getBoundingClientRect();
      // The desktop workspace uses CSS zoom, while the top layer uses viewport coordinates.
      const zoom = width / popup.offsetWidth || 1;
      const { left, top } = getPopoverPosition({
        anchorRect: { top: anchor.top, bottom: anchor.bottom, left: anchor.left + (anchor.width - width) / 2 },
        width, height,
        viewportWidth: viewport?.width || window.innerWidth,
        viewportHeight: viewport?.height || window.innerHeight,
        viewportLeft: viewport?.offsetLeft,
        viewportTop: viewport?.offsetTop,
      });
      popup.style.left = `${left / zoom}px`;
      popup.style.top = `${top / zoom}px`;
    };
    const dismissOnTabOut = (event) => {
      if (!popup.contains(event.target) && !trigger.contains(event.target)) popup.hidePopover();
    };
    position();
    popup.querySelector("form input, .resume-share-action")?.focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(popup);
    observer.observe(trigger);
    document.addEventListener("focusin", dismissOnTabOut);
    document.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", dismissOnTabOut);
      document.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open, triggerRef]);

  return (
    <>
      <button
        className="resume-icon-button resume-preview-new-button"
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={id}
        popoverTarget={id}
        ref={triggerRef}
      >
        <Share2 aria-hidden="true" size={15} />
        <span>Share</span>
      </button>
      <section
        className="resume-share-popover"
        id={id}
        ref={popupRef}
        role="dialog"
        aria-labelledby={`${id}-title`}
        popover="auto"
        onToggle={(event) => setOpen(event.currentTarget.matches(":popover-open"))}
      >
        <div className="resume-share-heading">
          <strong id={`${id}-title`}>{title}</strong>
          <button type="button" aria-label="Close sharing" popoverTarget={id} popoverTargetAction="hide">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
        {children}
      </section>
    </>
  );
}

// A controlled input moves its caret to the end when React replaces its value.
// Keep the selection attached to the unchanged text before or after a peer's edit.
function restoreSelection({ field, before, start, end, direction }) {
  const after = field.value;
  if (document.activeElement !== field || before === after) return;
  let prefix = 0;
  while (prefix < before.length && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < Math.min(before.length, after.length) - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) {
    suffix++;
  }
  const reposition = (offset) => {
    if (offset <= prefix) return offset;
    if (offset >= before.length - suffix) return offset + after.length - before.length;
    return after.length - suffix;
  };
  field.setSelectionRange(reposition(start), reposition(end), direction);
}

function PersonalResume(props) {
  const [, navigate] = useSearchParams();
  const shareTriggerRef = useRef(null);
  const [account, setAccount] = useState("");
  const [documents, setDocuments] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const profile = props.academicProfileDataId;
  useEffect(() => {
    let active = true;
    api
      .listSharedResumes({ academicProfileId: profile })
      .then((result) => {
        if (active) setDocuments(result.documents);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [profile]);
  async function invite(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { draft, layout } = props.resumeBuilder;
      const result = await api.shareResume({ draft, layout, account }, { academicProfileId: profile });
      navigate({ shared: result.id });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ResumeBuilderPage
      {...props}
      shareTriggerRef={shareTriggerRef}
      sharingControls={
        <SharePopover title="Invite an editor" buttonRef={shareTriggerRef}>
          <form onSubmit={invite}>
            <input
              className="resume-field__control"
              aria-label="Friend’s PrepMatrix email"
              required
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              placeholder="Friend’s PrepMatrix email"
            />
            <button className="resume-share-action" disabled={busy} type="submit">
              <UserPlus size={15} aria-hidden="true" />
              {busy ? "Creating…" : "Create shared copy"}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
          {documents.length > 0 && (
            <div className="resume-share-list">
              <strong>Shared resumes ({documents.length})</strong>
              {documents.map((item) => (
                <Link key={item.id} to={documentUrl(item.id)}>{item.name}</Link>
              ))}
            </div>
          )}
        </SharePopover>
      }
    />
  );
}

function SharedResume({ id, ...props }) {
  const [value, setValue] = useState(null);
  const [status, setStatus] = useState("Opening shared resume…");
  const [access, setAccess] = useState({});
  const [message, setMessage] = useState("");
  const [copyFallback, setCopyFallback] = useState(false);
  const [history, setHistory] = useState({});
  const [invitee, setInvitee] = useState("");
  const connection = useRef(null);
  const selection = useRef(null);
  const profile = props.academicProfileDataId;
  const user = props.userProfile?.id;
  useLayoutEffect(() => {
    if (selection.current) restoreSelection(selection.current);
    selection.current = null;
  }, [value]);
  useEffect(() => {
    const client = connectSharedResume({
      sync: (body) => api.syncSharedResume(id, body, { academicProfileId: profile }),
      checkpoint: `resume-edits:${user}:${profile}:${id}`,
      storage: window.sessionStorage,
      onChange: (next, origin) => {
        const field = document.activeElement;
        if (origin === "remote" && field?.matches(".resume-field__control") && field.selectionStart != null) {
          selection.current = {
            field, before: field.value, start: field.selectionStart,
            end: field.selectionEnd, direction: field.selectionDirection,
          };
        }
        setValue(next);
      },
      onStatus: setStatus,
      onHistory: setHistory,
      onAccess: ({ isOwner, editor, online }) => setAccess({ isOwner, editor, online }),
    });
    connection.current = client;
    const warn = (event) => {
      if (client.hasPending()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      client.close();
      window.removeEventListener("beforeunload", warn);
    };
  }, [id, user, profile]);
  const url = new URL(documentUrl(id), window.location.origin).href;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Editing link copied.");
    } catch {
      setCopyFallback(true);
    }
  }
  async function revoke() {
    try {
      await api.revokeResumeEditor(id, { academicProfileId: profile });
      setAccess((current) => ({ ...current, editor: null, online: null }));
      setMessage("Editor access removed.");
    } catch (error) {
      setMessage(error.message);
    }
  }
  const back = <Link to="/resume-builder">My resume builder</Link>;
  if (!value)
    return (
      <section className="resume-sharing">
        <p role="status">{status}</p>
        {back}
      </section>
    );
  return (
    <ResumeBuilderPage
      {...props}
      resumeBuilder={value}
      onResumeBuilderChange={(change, group) => connection.current.edit(change, group)}
      sharedHistory={{ ...history, move: (redo) => connection.current.move(redo), retry: () => connection.current.retry() }}
      sharedStatus={status}
      sharingControls={
        <SharePopover title="Shared resume">
          {access.online && <p>{access.online} is here</p>}
          <button className="resume-share-action" type="button" onClick={copy}>
            <Link2 size={15} aria-hidden="true" />
            Copy editing link
          </button>
          {copyFallback && (
            <input
              aria-label="Editing link"
              className="resume-field__control"
              value={url}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          )}
          {access.isOwner && access.editor && (
            <button type="button" className="resume-share-revoke" onClick={revoke}>
              Remove access for {access.editor}
            </button>
          )}
          {access.isOwner && !access.editor && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  const result = await api.inviteResumeEditor(id, invitee, {
                    academicProfileId: profile,
                  });
                  setAccess((current) => ({ ...current, editor: result.editor }));
                  setMessage("Editor invited. Send them the editing link.");
                  setInvitee("");
                } catch (error) {
                  setMessage(error.message);
                }
              }}
            >
              <label>
                Invite an editor
                <input
                  className="resume-field__control"
                  required
                  value={invitee}
                  placeholder="Friend’s PrepMatrix email"
                  onChange={(event) => setInvitee(event.target.value)}
                />
              </label>
              <button className="resume-share-action" type="submit">Invite editor</button>
            </form>
          )}
          {back}
          {message && <p role="status">{message}</p>}
        </SharePopover>
      }
    />
  );
}

export default function ResumeWorkspace(props) {
  const [params] = useSearchParams();
  const id = params.get("shared");
  const scope = `${props.userProfile?.id}/${props.academicProfileDataId}`;
  return id ? (
    <SharedResume key={scope + "/" + id} id={id} {...props} />
  ) : (
    <PersonalResume key={scope} {...props} />
  );
}

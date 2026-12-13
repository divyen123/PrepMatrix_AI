import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../utils/apiClient.js";
import { connectSharedResume } from "../utils/resumeSync.js";
import ResumeBuilderPage from "./ResumeBuilderPage.jsx";

const documentUrl = (id) => "/resume-builder?shared=" + encodeURIComponent(id);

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
      sharingControls={
        <details className="resume-sharing">
          <summary>
            Share resume{documents.length ? ` · Shared resumes (${documents.length})` : ""}
          </summary>
          <form onSubmit={invite}>
            <label>
              Invite an editor
              <input
                required
                value={account}
                onChange={(event) => setAccount(event.target.value)}
                placeholder="Friend’s PrepMatrix email"
              />
            </label>
            <button disabled={busy} type="submit">
              {busy ? "Creating…" : "Create shared copy"}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
          {documents.map((item) => (
            <Link key={item.id} to={documentUrl(item.id)}>
              {item.name}
            </Link>
          ))}
        </details>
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
      onResumeBuilderChange={(change) => connection.current.edit(change)}
      sharedStatus={status}
      sharingControls={
        <section className="resume-sharing" aria-label="Sharing">
          <strong>Shared resume</strong>
          {access.online && <span>{access.online} is here</span>}
          <button type="button" onClick={copy}>
            Copy editing link
          </button>
          {copyFallback && (
            <input
              aria-label="Editing link"
              value={url}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          )}
          {access.isOwner && access.editor && (
            <button type="button" onClick={revoke}>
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
                  required
                  value={invitee}
                  placeholder="Friend’s PrepMatrix email"
                  onChange={(event) => setInvitee(event.target.value)}
                />
              </label>
              <button type="submit">Invite editor</button>
            </form>
          )}
          {back}
          {message && <p role="status">{message}</p>}
        </section>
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

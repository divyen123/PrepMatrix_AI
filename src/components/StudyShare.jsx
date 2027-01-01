import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Link2, Mail, QrCode, Share2, X } from "lucide-react";
import { Link } from "react-router-dom";
import api from "../utils/apiClient";
import { studyHistories } from "../utils/studyContent";
import { TextWithMath } from "./visuals/MathText";
import "./StudyTools.css";

export const sharePath = "/api/study-shares";
const shareLink = id => window.location.origin + "/shared/" + id;

export function StudyDialog({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog aria-label={title} className="study-ui study-dialog" ref={ref} onCancel={close}
      onKeyDown={event => event.stopPropagation()}
      onClick={e => { e.stopPropagation(); if (e.target === ref.current) close(); }}>
      <div className="study-stack">
        <div className="study-row">
          <h3>{title}</h3>
          <button type="button" aria-label="Close dialog" onClick={close}><X size={16}/></button>
        </div>
        {children}
      </div>
    </dialog>, document.body,
  );
}

export function LinkActions({ id, title }) {
  const [qr, setQr] = useState("");
  const [notice, setNotice] = useState("");
  const link = shareLink(id);
  const body = encodeURIComponent(title + "\n" + link);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copied");
    } catch { setNotice("Select the link above and copy it manually."); }
  }
  async function showCode() {
    if (qr) return setQr("");
    try {
      const { default: QRCode } = await import("qrcode");
      setQr(await QRCode.toDataURL(link, { width: 210 }));
    } catch { setNotice("Could not create a QR code."); }
  }
  return <div className="study-stack">
    <input aria-label="Share link" readOnly value={link} onFocus={e => e.target.select()}/>
    <div className="study-actions">
      <button type="button" onClick={copy}><Copy size={15}/> Copy link</button>
      <button type="button" onClick={showCode}><QrCode size={15}/> QR</button>
      <a href={"mailto:?subject=" + encodeURIComponent(title) + "&body=" + body}><Mail size={15}/> Email</a>
      <a href={"https://wa.me/?text=" + body} target="_blank" rel="noreferrer">WhatsApp</a>
    </div>
    {qr && <img className="study-qr" src={qr} alt="QR code for the shared link"/>}
    {notice && <small role="status">{notice}</small>}
  </div>;
}

export function AccessFields({ value, change, permission, onPermissionChange }) {
  return <div className="study-actions">
    <input aria-label="Invite account" placeholder="Username or email" maxLength={160} value={value}
      onChange={e => change(e.target.value)}/>
    {onPermissionChange ? (
      <select aria-label="Permission" value={permission} onChange={e => onPermissionChange(e.target.value)}>
        <option value="viewer">Viewer</option>
        <option value="editor">Editor</option>
      </select>
    ) : <span aria-label="Permission">Viewer</span>}
  </div>;
}

export function Expiry({ days, setDays }) {
  return <select aria-label="Link expiry" value={days} onChange={e => setDays(Number(e.target.value))}>
    <option value={1}>Expires in 1 day</option>
    <option value={7}>Expires in 7 days</option>
    <option value={30}>Expires in 30 days</option>
    <option value={0}>No expiry</option>
  </select>;
}

export function ShareForm({ item, close, onView, onCreated }) {
  const [title, setTitle] = useState(item.title || "");
  const [subject, setSubject] = useState(item.subject || "");
  const [audience, setAudience] = useState("invite");
  const [account, setAccount] = useState("");
  const [permission, setPermission] = useState("viewer");
  const [days, setDays] = useState(7);
  const [allowCopy, setAllowCopy] = useState(false);
  const [fictional, setFictional] = useState(false);
  const [selected, setSelected] = useState(item.sections.map(part => !part.answer));
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parts = item.sections.filter((_, i) => selected[i]);
  const groups = [...new Set(item.sections.map(part => part.group).filter(Boolean))];
  const medical = item.type === "medical";
  const editing = item.type === "note" && audience === "invite" && permission === "editor";
  const history = studyHistories[item.type];
  const valid = title.trim() && parts.length && (!medical || fictional);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const doc = await api.post(sharePath, {
        type: item.type, title, subject, sections: parts, audience, account, days, allowCopy: !editing && allowCopy, fictional,
        ...(editing && { permission: "editor" }),
      });
      setResult(doc);
      onCreated?.(doc);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  if (result) return <StudyDialog title="Ready to share" close={close}>
    <p>{result.collaborative
      ? `“${result.note.topic}” is in your Notes. Send this link to ${result.note.collaboration.partner} to edit it together.`
      : result.audience === "invite" ? "Only invited accounts can view this link." : result.audience === "public" ? "Anyone with the link can view this snapshot." : "Anyone signed in with this link can view it."}</p>
    <LinkActions {...result}/>
    <Link to={"/shared/" + result.id} onClick={() => { close(); onView?.(); }}>
      <Link2 size={16}/> View shared link
    </Link>
  </StudyDialog>;
  return <StudyDialog title={"Share " + item.type} close={close}>
    <input aria-label="Shared title" maxLength={180} value={title} onChange={e => setTitle(e.target.value)}/>
    {item.type === "notebook" && <input aria-label="Shared subject" placeholder="Subject" maxLength={140}
      value={subject} onChange={e => setSubject(e.target.value)}/>}
    <div className="study-row"><strong>Preview · {parts.length} selected</strong>
      <button type="button" onClick={() => setSelected(item.sections.map(s => !s.answer && !selected.some(Boolean)))}>
        {selected.some(Boolean) ? "Clear" : "Select all"}
      </button>
    </div>
    {groups.length > 1 && <select aria-label="Select a group" value="" onChange={e => {
      if (e.target.value) setSelected(item.sections.map(s => !s.answer && s.group === e.target.value));
    }}>
      <option value="">Select one {item.type === "schedule" ? "day" : item.type === "notebook" ? "chapter" : "group"}</option>
      {groups.map(group => <option key={group}>{group}</option>)}
    </select>}
    <div className="study-parts">
      {item.sections.map((part, i) => <div className="study-part" key={i}>
        <input aria-label={"Include " + part.title} type="checkbox" checked={selected[i]} onChange={() => setSelected(selected.map((v, j) => j === i ? !v : v))}/>
        <details><summary>{part.group && part.group + " · "}{part.title}</summary><p>{item.type === "chat" ? <TextWithMath text={part.text}/> : part.text}</p>{part.href && <small>{part.href}</small>}</details>
      </div>)}
    </div>
    <small>{editing
      ? "The editor will see your username, title and selected text. Check them for personal details."
      : "Viewers can read your username, title and selected text. Check them for personal details. Files, scores and future changes stay private."}</small>
    {medical && <label><input type="checkbox" checked={fictional} onChange={e => setFictional(e.target.checked)}/> Only fictional training cases, with no patient information</label>}
    <div className="study-actions">
      <select aria-label="Who can open" value={audience} onChange={e => { setAudience(e.target.value); setPermission("viewer"); }}>
        <option value="invite">Invited accounts only</option>
        <option value="link">Link · signed-in viewers</option>
        <option value="public">Anyone with link · public view</option>
      </select>
      <Expiry days={days} setDays={setDays}/>
    </div>
    {audience === "invite" && <AccessFields value={account} change={setAccount} permission={permission}
      onPermissionChange={item.type === "note" ? setPermission : undefined}/>}
    {editing && <small>You'll both edit a separate copy in Notes. Your original stays private. When the link expires or you revoke it, saved copies become independent.</small>}
    {!editing && (history || item.type === "chat" || item.type === "materials") && <label><input type="checkbox" checked={allowCopy} onChange={e => setAllowCopy(e.target.checked)}/>
      {history ? `Allow friends to save independent copies in ${history.name}, even after link removal.` : item.type === "chat" ? "Allow viewers to continue a copy in their AI Chat." : "Allow viewers to save materials to their own library."}
    </label>}
    {error && <p role="alert">{error}</p>}
    <div className="study-actions">
      <button className="study-primary" type="button" disabled={busy || !valid || (audience === "invite" && !account.trim())} onClick={submit}>
        <Share2 size={15}/> {busy ? "Saving…" : "Create link"}
      </button>
    </div>
  </StudyDialog>;
}

export default function StudyShare({ item, label = "Share", compact = false, className = "study-trigger", iconSize = 15, onView, onCreated }) {
  const [open, setOpen] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function show(e) {
    e.stopPropagation();
    setLoading(true);
    setError("");
    try {
      const content = typeof item === "function" ? await item() : item;
      if (!content?.sections?.length) throw Error("There is no shareable content in this item.");
      setOpen(content);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  }
  return <>
    <button className={className} type="button" aria-label={label} aria-haspopup="dialog" title={label}
      onClick={show} disabled={loading}>
      <Share2 aria-hidden="true" size={iconSize}/>{!compact && label}
    </button>
    {error && <StudyDialog title={label} close={() => setError("")}><p role="alert">{error}</p></StudyDialog>}
    {open && <ShareForm item={open} close={() => setOpen(null)} onView={onView} onCreated={onCreated}/>}
  </>;
}

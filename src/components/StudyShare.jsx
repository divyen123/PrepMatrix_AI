import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Link2, Mail, QrCode, Share2, X } from "lucide-react";
import { Link } from "react-router-dom";
import api from "../utils/apiClient";
import { studyHistories } from "../utils/studyContent";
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

export function AccessFields({ value, change }) {
  return <div className="study-actions">
    <input aria-label="Invite account" placeholder="Username or email" maxLength={160} value={value.account}
      onChange={e => change({ ...value, account: e.target.value })}/>
    <select aria-label="Permission" value={value.role} onChange={e => change({ ...value, role: e.target.value })}>
      <option value="viewer">Viewer</option>
      <option value="contributor">Contributor · comment</option>
      <option value="editor">Editor · edit and comment</option>
    </select>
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

function ShareForm({ item, close, onCreated }) {
  const room = item.type === "room";
  const [title, setTitle] = useState(item.title || "");
  const [subject, setSubject] = useState(item.subject || "");
  const [audience, setAudience] = useState(room ? "link" : "invite");
  const [invite, setInvite] = useState({ account: "", role: room ? "contributor" : "viewer" });
  const [days, setDays] = useState(7);
  const [allowCopy, setAllowCopy] = useState(false);
  const [fictional, setFictional] = useState(false);
  const [selected, setSelected] = useState(item.sections.map(part => !part.answer));
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parts = item.sections.filter((_, i) => selected[i]);
  const groups = [...new Set(item.sections.map(part => part.group).filter(Boolean))];
  const medical = item.type === "medical" || item.medical;
  const history = studyHistories[item.type];
  const valid = title.trim() && parts.length && (!medical || fictional);
  async function submit(mode) {
    setBusy(true);
    setError("");
    try {
      const doc = await api.post(sharePath, {
        type: item.type, title, subject, sections: parts, audience: mode, ...invite, days, allowCopy, fictional,
      });
      setResult(doc);
      onCreated?.(doc);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  if (result) return <StudyDialog title={result.audience === "private" ? "Saved to your library" : "Ready to share"} close={close}>
    {result.audience !== "private" && <>
      <p>{result.audience === "invite" ? "Only invited accounts can open this link." : result.audience === "public" ? "Anyone with the link can read this snapshot." : "Anyone signed in with this link can join."}</p>
      <LinkActions {...result}/>
    </>}
    <Link to={"/shared/" + result.id} onClick={close}><Link2 size={16}/> Open in Study Hub</Link>
  </StudyDialog>;
  return <StudyDialog title={room ? "Start a study room" : "Share " + item.type} close={close}>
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
        <details><summary>{part.group && part.group + " · "}{part.title}</summary><p>{part.text}</p>{part.href && <small>{part.href}</small>}</details>
      </div>)}
    </div>
    <small>{room ? "Members can see each other’s usernames, messages and any progress they choose to post." : "Your username, title and selected text appear in the shared copy. Check them for personal details. Files, scores and future edits to the original stay private."}</small>
    {medical && <label><input type="checkbox" checked={fictional} onChange={e => setFictional(e.target.checked)}/> Only fictional training cases, with no patient information</label>}
    <div className="study-actions">
      <select aria-label="Who can open" value={audience} onChange={e => setAudience(e.target.value)}>
        <option value="invite">Invited accounts only</option>
        <option value="link">{room ? "Link · signed-in participants" : "Link · signed-in viewers"}</option>
        {!room && <option value="public">Anyone with link · public view</option>}
      </select>
      <Expiry days={days} setDays={setDays}/>
    </div>
    {audience === "invite" && <AccessFields value={invite} change={setInvite}/>}
    {!room && <label><input type="checkbox" checked={allowCopy} onChange={e => setAllowCopy(e.target.checked)}/>
      {history ? `Allow friends to save independent copies in ${history.name} and Study Hub, even after link removal.` : "Allow independent copies that survive link removal"}
    </label>}
    {error && <p role="alert">{error}</p>}
    <div className="study-actions">
      <button className="study-primary" type="button" disabled={busy || !valid || (audience === "invite" && !invite.account.trim())} onClick={() => submit(audience)}>
        <Share2 size={15}/> {busy ? "Saving…" : room ? "Create room" : "Create link"}
      </button>
      {!room && <button type="button" disabled={busy || !valid} onClick={() => submit("private")}><Check size={15}/> Save privately for a pack</button>}
    </div>
  </StudyDialog>;
}

export default function StudyShare({ item, label = "Share", onCreated, compact = false }) {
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
    <button className="study-trigger" type="button" aria-label={label} title={label}
      onClick={show} disabled={loading}>
      <Share2 size={15}/>{!compact && label}
    </button>
    {error && <small role="alert">{error}</small>}
    {open && <ShareForm item={open} close={() => setOpen(null)} onCreated={onCreated}/>}
  </>;
}

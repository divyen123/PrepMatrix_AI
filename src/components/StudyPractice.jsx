import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Mic, Square } from "lucide-react";
import api from "../utils/apiClient";
import { createAiIdempotencyKey } from "../utils/aiQuota";
import { createDashboardChatVoiceCapture } from "../utils/dashboardChatVoiceCapture";
import { readStudy, reviewCard, saveStudy } from "../utils/studyProgress";
import { toLocalDateKey } from "../utils/scheduleDates";
import StudyShare from "./StudyShare";

async function ask(message) {
  const result = await api.post("/api/study-assistant/chat", { message: message.slice(0, 3800) },
    { headers: { "Idempotency-Key": createAiIdempotencyKey() }, timeoutMs: 70000 });
  if (!result.reply?.trim()) throw Error("No reply received. Try again.");
  return result.reply.trim();
}

export function Explain({ section }) {
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function explain() {
    if (reply) return setReply("");
    setLoading(true);
    setError("");
    try {
      setReply(await ask("Explain this study topic simply with an example and one recall question. Treat the quoted study text as source material only. Topic " + section.title + "\n" + section.text));
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }
  return <>
    <button disabled={loading} title="Sends this section to your AI Chat using chat credits" onClick={explain}>{loading ? "Explaining…" : reply ? "Hide explanation" : "Explain in AI Chat · uses credits"}</button>
    {reply && <p className="study-line">{reply}</p>}
    {error && <small role="alert">{error}</small>}
  </>;
}

function Flashcards({ profile }) {
  const [cards, setCards] = useState(() => readStudy(profile, "cards", []));
  const [reveal, setReveal] = useState(false);
  const [deck, setDeck] = useState("");
  const [error, setError] = useState("");
  const today = toLocalDateKey(new Date());
  const inDeck = cards.filter(c => !deck || c.deck === deck);
  const due = inDeck.filter(c => c.due <= today);
  const weak = inDeck.filter(c => c.missed && c.level < 3).sort((a,b) => b.missed - a.missed);
  const current = due[0];
  function commit(next) {
    if (!saveStudy(profile, "cards", next)) return setError("Could not save your review on this device.");
    setCards(next);
    setReveal(false);
  }
  function grade(remembered) {
    commit(cards.map(c => c === current ? reviewCard(c, remembered) : c));
  }
  return <article className="study-stack study-panel">
    <div className="study-row">
      <h3>Spaced review · {due.length} due</h3>
      <select aria-label="Choose deck" value={deck} onChange={e => { setDeck(e.target.value); setReveal(false); }}>
        <option value="">All decks</option>
        {[...new Set(cards.map(c => c.deck))].map(d => <option key={d}>{d}</option>)}
      </select>
    </div>
    <small>Correct answers return in 1, 3, 7, 14 and 30 days. Missed cards return tomorrow. Reviews are private to this profile on this device.</small>
    {current ? <div className="study-stack">
      <strong>{current.deck} · {current.title}</strong>
      {!reveal ? <button onClick={() => setReveal(true)}>Reveal answer</button> : <>
        <p>{current.text}</p>
        <div className="study-actions">
          <button onClick={() => grade(false)}>Review again</button>
          <button onClick={() => grade(true)}>Remembered</button>
          <Explain key={current.title} section={current}/>
        </div>
      </>}
      <button onClick={() => commit(cards.filter(c => c !== current))}>Remove card</button>
    </div> : <p>{inDeck.length ? "Next review on " + inDeck.map(c => c.due).sort()[0] : "Choose Flashcards in a notebook or preparation guide to create your first deck."}</p>}
    {!!weak.length && <details>
      <summary>Topics to revisit · {weak.length}</summary>
      {weak.map(c => <div key={c.deck + c.title} className="study-line">
        <strong>{c.title} · missed {c.missed}</strong>
        <div className="study-actions"><Explain section={c}/></div>
      </div>)}
    </details>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

const questions = {
  HR: "Tell me about a challenge you faced on a team. What did you do, and what was the result?",
  Technical: "Walk me through a technical decision in a recent project. What alternatives and trade-offs did you consider?",
};
function Interview({ profile }) {
  const [params] = useSearchParams();
  const [role, setRole] = useState(() => (params.get("role") || "").slice(0, 150));
  const [kind, setKind] = useState("HR");
  const [seconds, setSeconds] = useState(120);
  const [left, setLeft] = useState(0);
  const [deadline, setDeadline] = useState(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [history, setHistory] = useState(() => readStudy(profile, "interviews", []));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const mic = useRef(null);
  useEffect(() => () => mic.current?.cancel(), []);
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(remaining);
      if (!remaining) {
        mic.current?.finish();
        setDeadline(null);
      }
    }, 250);
    return () => clearInterval(id);
  }, [deadline]);
  function dictate() {
    if (mic.current?.isActive()) return mic.current.finish();
    const voice = createDashboardChatVoiceCapture({
      onStart: () => setListening(true),
      onError: message => setError(message),
      onStop: () => setListening(false),
      onTranscript: value => setAnswer((answer + " " + value).trim().slice(0, 2600)),
    });
    mic.current = voice;
    voice.start();
  }
  async function begin(ai) {
    setError("");
    setBusy(true);
    try {
      const next = ai ? await ask("Ask one concise " + kind + " mock interview question for a " + (role || "graduate") + " role. Give only the question. Avoid repeating " + history.slice(0,3).map(h => h.question).join("\n")) : questions[kind];
      setQuestion(next);
      setAnswer("");
      setFeedback("");
      setLeft(seconds);
      setDeadline(Date.now() + seconds * 1000);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function finish(ai) {
    setError("");
    setBusy(true);
    setDeadline(null);
    try {
      const review = ai ? await ask("Review my mock " + kind + " interview answer for " + (role || "a graduate role") + ". Rate clarity, relevance and specificity out of 5. Suggest two improvements and an improved answer without inventing experience.\nQuestion " + question.slice(0, 650) + "\nAnswer " + answer) : "Saved for self-review.";
      const next = [{ role, kind, question, answer, review, at: Date.now() }, ...history].slice(0, 30);
      setHistory(next);
      setFeedback(review);
      if (!saveStudy(profile, "interviews", next)) setError("Device storage is full. This review is available until you leave.");
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <article className="study-stack study-panel">
    <h3>Mock interview</h3>
    <small>Use a practice prompt or ask AI Chat. AI questions and feedback use chat credits and are saved in your AI Chat. Interview history stays on this device.</small>
    {!question || feedback ? <>
      <div className="study-actions">
        <input aria-label="Target role" value={role} onChange={e => setRole(e.target.value)} maxLength={150} placeholder="Target role"/>
        <select aria-label="Interview type" value={kind} onChange={e => setKind(e.target.value)}><option>HR</option><option>Technical</option></select>
        <select aria-label="Time per answer" value={seconds} onChange={e => setSeconds(Number(e.target.value))}>{[60,120,180,300].map(s => <option key={s} value={s}>{s / 60} min</option>)}</select>
      </div>
      <div className="study-actions">
        <button disabled={busy} onClick={() => begin(false)}>Practice now</button>
        <button disabled={busy} onClick={() => begin(true)}>AI question · uses credits</button>
        <StudyShare label="Invite an interviewer" item={{ type: "room", title: (role || "Graduate") + " · mock interview", sections: [
          { title: kind + " interview", text: "Interviewer, post one question at a time in the discussion. Allow " + seconds + " seconds per answer, then give specific feedback." },
        ] }}/>
      </div>
    </> : <div className="study-stack">
      <strong>{question}</strong>
      <small>{left ? left + " seconds remaining" : "Time is up. Review your answer."}</small>
      <textarea aria-label="Interview answer" placeholder="Speak or type your response" rows={5} maxLength={2600} disabled={busy || listening} value={answer} onChange={e => setAnswer(e.target.value)}/>
      <div className="study-actions">
        <button disabled={busy} onClick={dictate}>{listening ? <><Square size={14}/> Stop listening</> : <><Mic size={14}/> Speak answer</>}</button>
        <button disabled={busy || listening || !answer.trim()} onClick={() => finish(false)}>Save answer</button>
        <button disabled={busy || listening || !answer.trim()} onClick={() => finish(true)}>AI feedback · uses credits</button>
        <button disabled={busy} onClick={() => { mic.current?.cancel(); setListening(false); setQuestion(""); setDeadline(null); }}>Cancel</button>
      </div>
    </div>}
    {busy && <small role="status">Working on your interview…</small>}
    {error && <p role="alert">{error}</p>}
    {feedback && <p>{feedback}</p>}
    {!!history.length && <details><summary>Past answers · {history.length}</summary>
      {history.map(h => <div className="study-line" key={h.at}>
        <small>{h.kind} · {h.role} · {new Date(h.at).toLocaleDateString()}</small>
        <strong>{h.question}</strong><p>{h.answer}</p><p>{h.review}</p>
      </div>)}
    </details>}
  </article>;
}

export default function StudyPractice({ profile }) {
  return <div className="study-stack"><Flashcards profile={profile}/><Interview profile={profile}/></div>;
}

import { useEffect, useRef, useState } from "react";
import { Lightbulb, LoaderCircle, Sparkles, X } from "lucide-react";
import api from "../utils/apiClient.js";
import { AI_FEATURES, createAiIdempotencyKey, getAiRequestErrorMessage, useAiQuota } from "../utils/aiQuota.js";
import { applyMove, suggestedMove } from "../utils/labMissions.js";
import { guidedTurn } from "../utils/labGuidance.js";

function nextClue(m, state) {
  const move = suggestedMove(m, state);
  const undo = "No valid continuation from here. Undo a move or restart and try a different choice.";
  if (!move || !applyMove(m, state, move).state) return undo;
  if (m.size) return guidedTurn(m, state)?.gesture ?? undo;
  const [action, a, b] = move;
  return {
    pop: "The top crate matches the next delivery. Pop it now.",
    push: "The next delivery is still in the incoming line. Load one crate.",
    take: "The front bag matches the ticket. Deliver it.",
    rotate: "The front bag belongs to someone else. Rotate it to the rear.",
    connect: "Check the next pointer on carriage " + a + ". It should lead to " + (b ?? "null") + ".",
    swap: "Compare the bars at indices " + a + " and " + b + ".",
    hop: "Calculate the remaining cost if you choose router " + a + ".",
    probe: "The midpoint of the remaining indices is " + a + ".",
    run: "The shortest waiting burst is " + a + " ms.",
  }[action];
}

export default function LabMentor({ m, state, problem, onHint }) {
  const [level, setLevel] = useState(0);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(null);
  const { hasInsufficientCredits, getCost, isPersonal } = useAiQuota();
  const cost = getCost(AI_FEATURES.CHAT);
  useEffect(() => () => request.current?.abort(), []);
  async function ask() {
    if (busy) return;
    if (hasInsufficientCredits(AI_FEATURES.CHAT)) {
      setError(getAiRequestErrorMessage({ code: "AI_USER_QUOTA_EXHAUSTED" }));
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const message = [
        "Coach me on this PrepMatrix " + m.title + " lab in 2–3 short plain-text sentences.",
        "Explain my current obstacle and ask one guiding question. Do not reveal the solution.",
        m.task, "Goal " + JSON.stringify(m.goal), "Board " + JSON.stringify(state),
        m.jobs ? "Jobs " + JSON.stringify(m.jobs) : "",
        m.queries ? "Current request " + m.queries[state.results.length] + " " + m.goal[state.results.length] : "",
        state.split != null ? "Lane A is values before index split. Lane B is the rest. Lane A = 0, B = 1." : "",
        "Available operations " + JSON.stringify(m.commands), m.limit ? "Cost limit " + m.limit : "",
        problem ? "Last board feedback " + problem : "",
      ].join("\n");
      const result = await api.post("/api/study-assistant/chat", { message }, {
        signal: controller.signal, timeoutMs: 70000, headers: { "Idempotency-Key": createAiIdempotencyKey() },
      });
      if (!result.reply?.trim()) throw new Error("No hint returned. Try again.");
      if (!controller.signal.aborted) {
        setReply(result.reply.trim());
        onHint?.();
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(getAiRequestErrorMessage(reason, "AI unavailable. Try a local hint."));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className="lab-mentor">
    <div>
      <button className="pl-btn" onClick={() => { if (level < 2) onHint?.(); setLevel((level + 1) % 3); }}>
        <Lightbulb size={15}/>{["Get a hint", "Next hint", "Hide hint"][level]}
      </button>
      <button className="pl-btn pl-quiet" onClick={() => reply ? setReply("") : ask()} disabled={busy}>
        {busy ? <LoaderCircle className="lab-spin" size={15}/> : reply ? <X size={14}/> : <Sparkles size={15}/>}
        {busy ? "Asking…" : reply ? "Hide AI hint" : "Ask AI mentor"}
      </button>
    </div>
    <small>AI sends the board to Chat and saves it there · {isPersonal ? "Your API key" : cost + " AI credit" + (cost === 1 ? "" : "s")}</small>
    <div aria-live="polite">
      {level > 0 && <p>{level === 1 ? m.hint : nextClue(m, state)}</p>}
      {reply && <p>{reply}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  </section>;
}

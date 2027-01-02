import { useState } from "react";
import { AudioLines, CheckCircle2, CircleHelp, Lightbulb, LoaderCircle, Mic, Sparkles, Square } from "lucide-react";
import useNotebookDictation from "../hooks/useNotebookDictation";
import { AI_FEATURES, createAiIdempotencyKey, getAiRequestErrorMessage, useAiQuota } from "../utils/aiQuota";
import api from "../utils/apiClient";
import { LEARNING_PRIVACY_CONSENT_VERSION } from "../utils/learningPrivacyConsent";
import { getNotebookRecallTopics } from "../utils/notebookRecall";
import { AiCreditCost } from "./AiQuotaProvider";
import "./LearningRecallSession.css";
import "./LearningTeachBack.css";

function Feedback({ feedback }) {
  return <div className="teach-feedback">
    <h4><Sparkles size={16} /> AI review</h4>
    {[
      ["What you covered", feedback.covered, <CheckCircle2 key="covered" size={15} />],
      ["Missing concepts", feedback.missing, <Lightbulb key="missing" size={15} />],
      ["What to correct", feedback.corrections, <CircleHelp key="corrections" size={15} />],
    ].map(([heading, items, icon]) => items.length > 0 && (
      <section key={heading}>
        <h5>{icon}{heading}</h5>
        <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
      </section>
    ))}
    {!feedback.missing.length && !feedback.corrections.length && <p>No major gaps identified.</p>}
    <section className="teach-followup"><strong>Try explaining this next</strong><p>{feedback.followUp}</p></section>
  </div>;
}

export default function LearningTeachBack({
  academicProfileDataId, notebook, nodes, selectedNode, onSelectNode, onOpenNotes, visible, voiceAssistant, withConsent,
}) {
  const topics = getNotebookRecallTopics(nodes);
  const topic = selectedNode?.type === "topic" ? selectedNode : topics[0];
  const [drafts, setDrafts] = useState({});
  const id = topic?.id;
  const { response = "", busy, feedback, error } = drafts[id] || {};
  const { hasInsufficientCredits, isSupported } = useAiQuota();
  const unavailable = isSupported?.(AI_FEATURES.TEACH_BACK) === false;
  const insufficient = hasInsufficientCredits(AI_FEATURES.TEACH_BACK);
  const update = next => setDrafts(previous => ({ ...previous, [id]: next }));
  const edit = text => update({ response: text });
  const { capture, listening, voiceMessage, setVoiceMessage, toggleDictation } = useNotebookDictation({
    enabled: visible && !busy, promptId: id, response, setResponse: edit, voiceAssistant,
  });
  if (!topic) return <p className="notebook-recall-empty">Choose a notebook with topics to start teaching.</p>;

  const requestReview = async () => {
    update({ response, busy: true });
    try {
      const result = await api.post(`/api/learning-notebooks/${encodeURIComponent(notebook.id)}/teach-back`, {
        transcript: response.trim(), topicId: id,
        privacyConsent: { accepted: true, version: LEARNING_PRIVACY_CONSENT_VERSION },
      }, {
        academicProfileId: academicProfileDataId, timeoutMs: 90_000,
        headers: { "Idempotency-Key": createAiIdempotencyKey() },
      });
      if (result?.topicId !== id || !result.feedback) throw new Error("Review unavailable. Please try again.");
      update({ response, feedback: result.feedback });
    } catch (failure) {
      update({ response, error: getAiRequestErrorMessage(failure, "Could not review your explanation.") });
    }
  };

  return <div className="notebook-recall teach-back">
    <header className="notebook-recall-header">
      <div>
        <span className="notebook-recall-eyebrow"><AudioLines size={16} /> Teach-back</span>
        <h3>Explain it to a classmate</h3>
        <p>Describe the idea in your own words and give an example. AI will check for missing concepts.</p>
      </div>
    </header>
    <div className="notebook-recall-layout">
      <aside className="notebook-recall-topics">
        <h4>Choose a topic</h4>
        <div className="notebook-recall-topics__list">
          {topics.map(item => (
            <button key={item.id} aria-current={id === item.id || undefined}
              className={id === item.id ? "is-active" : ""} onClick={() => onSelectNode(item.id)} type="button">
              <strong>{item.title}</strong>
              <small>{drafts[item.id]?.busy ? "Reviewing…" : drafts[item.id]?.feedback ? "Reviewed" : drafts[item.id]?.response ? "Draft" : item.chapterName}</small>
            </button>
          ))}
        </div>
      </aside>
      <section className="notebook-recall-check">
        <div className="notebook-recall-check__heading">
          <span>{topic.chapterName || notebook.subjectName}</span><h4>{topic.title}</h4>
        </div>
        <label className="notebook-recall-response">
          <span>Your explanation</span>
          <textarea value={response} readOnly={busy} rows={5}
            placeholder="Speak or type here. You can edit the transcript before sending."
            onChange={event => {
              capture.current?.cancel();
              setVoiceMessage("");
              edit(event.target.value);
            }} />
        </label>
        <small>Speech uses your browser’s transcription service. Review sends this text, the topic reference and your academic context to the AI provider.</small>
        <div className="notebook-recall-actions">
          <button type="button" className="is-secondary recall-mic" aria-pressed={listening} disabled={busy} onClick={toggleDictation}>
            {listening ? <Square size={15}/> : <Mic size={16}/>}
            {listening ? "Stop listening" : "Speak"}
          </button>
          <button type="button" disabled={listening || busy || !response.trim() || response.length > 5000 || insufficient || unavailable || !!feedback}
            onClick={() => withConsent(requestReview)}>
            {busy ? <><LoaderCircle className="spinner" size={16}/> Reviewing…</> :
              <><Sparkles size={16}/> Review explanation <AiCreditCost feature={AI_FEATURES.TEACH_BACK}/></>}
          </button>
          {response && !busy && !listening && <button className="is-secondary" type="button" onClick={() => edit("")}>Start over</button>}
        </div>
        <div role="status">
          {voiceMessage && <p>{voiceMessage}</p>}
          {response.length > 5000 && <p>Shorten your explanation by {response.length - 5000} characters.</p>}
          {unavailable ? <p>Teach-back reviews are unavailable on this server.</p> : insufficient && <p>Not enough AI credits for a review.</p>}
          {error && <p>{error}</p>}
          {feedback && <Feedback feedback={feedback} />}
        </div>
        <button className="notebook-recall-notes-link" onClick={() => onOpenNotes(id)} type="button">Review this topic in your notebook</button>
      </section>
    </div>
  </div>;
}

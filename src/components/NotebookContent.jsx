import { useState } from "react";
import { Check, CalendarPlus, LoaderCircle, RefreshCw, Save, Shapes, Target } from "lucide-react";
import { AiCreditCost } from "./AiQuotaProvider";
import NotebookLectures, { LecturePlayer } from "./NotebookLectures.jsx";
import StudyVisual from "./visuals/StudyVisual.jsx";
import { AI_FEATURES, useAiQuota } from "../utils/aiQuota";
import { liveModelsFor } from "../utils/liveModels/match.js";
import { getRevisedNoteTopicIds } from "../utils/learningRevisedNoteActions.js";

function Paragraphs({ text }) {
  return String(text || "").split(/\n+/u).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>);
}

function Points({ title, values }) {
  if (!values?.length) return null;
  return <section className="notebook-content-points"><h4>{title}</h4><ul>{values.map((value, index) => <li key={index}>{value}</li>)}</ul></section>;
}

function VisualsBanner({ topicCount, visuals: { draw, error, included, missing, unavailable, working } }) {
  const ready = topicCount - missing.length;
  const Icon = working ? LoaderCircle : Shapes;
  if (unavailable) return <section aria-label="Topic visuals" className="notebook-visuals-banner">
    <Icon aria-hidden="true" size={20} />
    <p role="status">
      <strong>Visuals are on their way</strong>
      <span>PrepMatrix is still updating. Come back a little later to see these topics as visuals.</span>
    </p>
  </section>;
  return <section aria-label="Topic visuals" className="notebook-visuals-banner">
    <Icon aria-hidden="true" className={working ? "spinner" : ""} size={20} />
    <p role="status">
      <strong>{working ? "Drawing visuals for your topics" : ready ? `${missing.length} ${missing.length === 1 ? "topic has" : "topics have"} no visual yet` : "See these topics as visuals"}</strong>
      <span>{working ? `${ready} of ${topicCount} ready. You can keep reading.` : error || "Steps, cycles, comparisons, timelines and sliders to play with, drawn from your notes."}</span>
    </p>
    {!working && <div>
      <button onClick={() => draw({ useCredit: !included })} type="button"><Shapes aria-hidden="true" size={15} />{error ? "Try again" : "Draw visuals"}</button>
      {!included && <AiCreditCost feature={AI_FEATURES.NOTEBOOK_VISUALS} />}
    </div>}
  </section>;
}

function RedrawButton({ topicId, visuals: { draw, drawing } }) {
  const cost = useAiQuota().getCost(AI_FEATURES.NOTEBOOK_VISUALS);
  const redrawing = drawing.includes(topicId);
  return <button className="notebook-visual-redraw" disabled={drawing.length > 0} onClick={() => draw({ topicId, useCredit: true })} title="Ask the AI for a different visual" type="button">
    <RefreshCw aria-hidden="true" className={redrawing ? "spinner" : ""} size={13} />
    {redrawing ? "Drawing…" : `Redraw${cost ? ` (${cost} credit${cost === 1 ? "" : "s"})` : ""}`}
  </button>;
}

export default function NotebookContent({ notebook, academicProfileDataId, visible = true, visuals = null, completionByTopic, onComplete, onPlanner, onSave, onRecall, isSaving }) {
  const [language, setLanguage] = useState("en");
  const [player, setPlayer] = useState(null);
  const notebookKey = `${academicProfileDataId}/${notebook.id}`;
  // The notebook tabs stay mounted when hidden. Leave no hidden audio or stale player behind.
  if (player && (!visible || player.notebookKey !== notebookKey)) setPlayer(null);
  const playLecture = (video) => setPlayer({ video, notebookKey, minimized: false });
  const topics = (notebook.chapters || []).flatMap((chapter) => (chapter.topics || []).map((topic) => ({ ...topic, chapterName: chapter.title, subjectName: notebook.subjectName, type: "topic" })));
  const savedNotes = (notebook.revisedNotes || []).map((note) => ({ note, topicIds: getRevisedNoteTopicIds(note, notebook) }));
  const standaloneNotes = savedNotes.filter(({ topicIds }) => topicIds.length !== 1);
  return <div className="notebook-content-topics">
    {visuals?.missing.length > 0 && <VisualsBanner topicCount={topics.length} visuals={visuals} />}
    {topics.map((topic, index) => {
      const visual = visuals?.byTopic[topic.id];
      const complete = completionByTopic?.[topic.id] === true;
      const legacyNotes = topic.explanation?.trim() ? [] : savedNotes.filter(({ topicIds }) => topicIds.length === 1 && topicIds[0] === topic.id).map(({ note }) => note);
      const explanation = topic.explanation?.trim() || legacyNotes.map((note) => note.content).filter(Boolean).join("\n\n") || topic.summary;
      const keyPoints = [...new Set([...(topic.keyPoints || []), ...legacyNotes.flatMap((note) => note.keyPoints || [])])];
      const revisionTips = [...new Set([...(topic.revisionTips || []), ...legacyNotes.flatMap((note) => note.revisionTips || [])])];
      // A topic with one live model opens on it. With several, the AI's own visual is what ties them together.
      const models = visuals ? liveModelsFor({ title: topic.title, text: [topic.summary, explanation, ...keyPoints].join("\n") }) : [];
      const hasPractice = topic.applications?.length || topic.commonMistakes?.length || revisionTips.length;
      return <article className={`notebook-content-topic${complete ? " is-complete" : ""}`} id={`notebook-topic-${topic.id}`} key={topic.id}>
        <header><span>{String(index + 1).padStart(2, "0")}</span><div><small>{topic.chapterName !== topic.title ? topic.chapterName : notebook.subjectName}</small><h3>{topic.title}</h3></div><button aria-pressed={complete} className={complete ? "is-complete" : ""} onClick={() => onComplete(topic, !complete)} type="button"><Check size={15} />{complete ? "Completed" : "Mark completed"}</button></header>
        <Paragraphs text={explanation} />
        {(visual || models.length > 0) && <StudyVisual actions={!visuals.unavailable && <RedrawButton topicId={topic.id} visuals={visuals} />} models={models} modelsFirst={models.length === 1} paused={!visible} visual={visual} />}
        {!visual && visuals?.drawing.includes(topic.id) && <div aria-hidden="true" className="notebook-visual-waiting"><i /><i /><i /></div>}
        <Points title="Key points" values={keyPoints} />
        {topic.examples?.length > 0 && <section className="notebook-content-examples"><h4>Explained examples</h4>{topic.examples.map((example, exampleIndex) => <div key={exampleIndex}><Paragraphs text={example} /></div>)}</section>}
        {(topic.subtopics || []).map((subtopic) => <section className="notebook-content-subtopic" key={subtopic.id}><h4>{subtopic.title}</h4><Paragraphs text={subtopic.explanation || subtopic.summary} /><Points title="Remember" values={subtopic.keyPoints} />{subtopic.examples?.map((example, i) => <Paragraphs key={i} text={example} />)}</section>)}
        <div className="notebook-topic-review">
          {Boolean(hasPractice) && (
            <div>
              <Points title="In practice" values={topic.applications} />
              <Points title="Common mistakes" values={topic.commonMistakes} />
              <Points title="Revision cues" values={revisionTips} />
            </div>
          )}
          <NotebookLectures profile={academicProfileDataId} notebookId={notebook.id} topic={topic}
            language={language} onLanguage={setLanguage} visible={visible} onPlay={playLecture} />
        </div>
        <footer><button onClick={() => onRecall(topic)} type="button"><Target size={15} />Recall</button><button onClick={() => onPlanner(topic)} type="button"><CalendarPlus size={15} />Add to planner</button><button disabled={isSaving(topic)} onClick={() => onSave(topic)} type="button"><Save size={15} />{isSaving(topic) ? "Saving…" : "Save to Notes"}</button></footer>
      </article>;
    })}
    {!topics.length && <p className="learning-section-empty">No topic content is available for this notebook.</p>}
    {standaloneNotes.length > 0 && <section className="notebook-content-questions"><h3>Saved notes</h3>{standaloneNotes.map(({ note }, index) => <article key={note.id || index}><h4>{note.title || "Study notes"}</h4><Paragraphs text={note.content} /><Points title="Key points" values={note.keyPoints} /><Points title="Revision cues" values={note.revisionTips} /></article>)}</section>}
    {notebook.importantQuestions?.length > 0 && <section className="notebook-content-questions"><h3>Practice with explanations</h3>{notebook.importantQuestions.map((question) => <article key={question.id}><h4>{question.question}</h4><Paragraphs text={question.answer} /></article>)}</section>}
    {player && <LecturePlayer key={player.video.id} profile={academicProfileDataId} video={player.video} minimized={player.minimized}
      onToggle={() => setPlayer({ ...player, minimized: !player.minimized })} onClose={() => setPlayer(null)} />}
  </div>;
}

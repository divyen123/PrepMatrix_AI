import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Code2, ListChecks } from "lucide-react";
import { getLearningCheckpoints, LEARNING_CHECKPOINT_EVENT } from "../utils/learningCheckpoint";
import { onAcademicProfileBrowserDataCleared } from "../utils/academicProfileScope";
import "./ContinueLearning.css";

const types = {
  quiz: [ListChecks, "Solo quiz"],
  code: [Code2, "CodeMatrix"],
  notebook: [BookOpen, "Notebook"],
};

export default function ContinueLearning({ profile, availableRoutes }) {
  const [items, setItems] = useState(() => getLearningCheckpoints(profile, availableRoutes));
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const refresh = () => {
      setItems(getLearningCheckpoints(profile, availableRoutes));
      setIndex(0);
    };
    refresh();
    const unsubscribe = onAcademicProfileBrowserDataCleared(refresh);
    window.addEventListener(LEARNING_CHECKPOINT_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      unsubscribe();
      window.removeEventListener(LEARNING_CHECKPOINT_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [profile, availableRoutes]);

  const item = items[index];
  if (!item) return null;
  const [Icon, type] = types[item.kind];
  const move = delta => setIndex(current => (current + delta + items.length) % items.length);
  return (
    <section aria-label="Continue learning" className="db-continue">
      <Link to={item.to} state={item.state} aria-label={`Resume ${type} · ${item.title}`}>
        <span className="db-continue-icon"><Icon size={21} aria-hidden="true" /></span>
        <span className="db-continue-copy" aria-live="polite" aria-atomic="true">
          <small>Continue learning · {type}</small>
          <strong title={item.title}>{item.title}</strong>
          {item.detail && <span title={item.detail}>{item.detail}</span>}
        </span>
        <span className="db-continue-action"><span>Resume</span><ArrowRight size={17} /></span>
      </Link>
      {items.length > 1 && (
        <div className="db-continue-switch">
          <button type="button" aria-label="Previous unfinished activity" onClick={() => move(-1)}><ChevronLeft size={16} /></button>
          <span>{index + 1} / {items.length}</span>
          <button type="button" aria-label="Next unfinished activity" onClick={() => move(1)}><ChevronRight size={16} /></button>
        </div>
      )}
    </section>
  );
}

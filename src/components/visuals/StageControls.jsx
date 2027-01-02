import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { hueOf } from "../../utils/studyVisualHues.js";
import { QuizButton, QuizControls } from "./VisualQuiz.jsx";

/**
 * Back, play and next for a visual with stages, or the controls of its test while one is running.
 * `idle` says what there is before any stage has been chosen.
 */
export default function StageControls({ count, idle = "", noun, player, quiz }) {
  if (quiz.testing) return <QuizControls quiz={quiz} />;
  const label = player.playing ? "Pause" : player.atEnd ? "Replay" : "Play";
  const Icon = player.playing ? Pause : player.atEnd ? RotateCcw : Play;
  return (
    <div className="study-visual-controls">
      <button aria-label={`Previous ${noun}`} disabled={player.atStart} onClick={player.back} type="button"><ChevronLeft aria-hidden="true" size={17} /></button>
      <button className="is-main study-tone" onClick={player.toggle} style={{ "--hue": hueOf(player.index, count) }} type="button"><Icon aria-hidden="true" size={14} />{label}</button>
      <button aria-label={`Next ${noun}`} disabled={player.atEnd} onClick={player.next} type="button"><ChevronRight aria-hidden="true" size={17} /></button>
      <span aria-live={player.playing ? "off" : "polite"}>{idle || `${noun} ${player.index + 1} of ${count}`}</span>
      <QuizButton quiz={quiz} />
    </div>
  );
}

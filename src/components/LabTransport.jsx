import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";

export default function LabTransport({
  step, last, playing, speed, setSpeed, play, seek, reset, disabled = false, repeat = false,
}) {
  const ended = step === last;
  return (
    <div className="pl-transport">
      <button type="button" className="pl-btn pl-run" onClick={play} disabled={disabled}>
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        {playing ? "Pause" : ended ? (repeat ? "Run again" : "Replay") : step ? "Resume" : "Play"}
      </button>
      <button type="button" className="pl-btn" aria-label="Previous step" title="Previous step"
        onClick={() => seek(step - 1)} disabled={!step || disabled}><ChevronLeft size={18} /></button>
      <button type="button" className="pl-btn" aria-label="Next step" title="Next step"
        onClick={() => seek(step + 1)} disabled={ended || disabled}><ChevronRight size={18} /></button>
      <input aria-label="Go to step" type="range" min={0} max={last} value={step}
        aria-valuetext={`Step ${step + 1} of ${last + 1}`} disabled={disabled}
        onChange={event => seek(Number(event.target.value))} />
      <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
        {[0.5, 1, 1.5, 2, 3].map(s => <option key={s} value={s}>{s}×</option>)}
      </select>
      <button type="button" className="pl-btn pl-quiet" aria-label="Reset lab" title="Reset lab" onClick={reset}>
        <RotateCcw size={17}/>
      </button>
    </div>
  );
}

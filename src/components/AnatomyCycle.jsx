import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play, RotateCcw, SlidersHorizontal } from "lucide-react";
import { cycles, cycleAt, perMinute } from "../utils/anatomyCycles.js";

export function CyclePlayer({ id, settings, command, setPhase, phase, onSample }) {
  const info = cycles[id];
  const { rate, volume } = settings;
  const [playing, setPlaying] = useState(command.playing);
  const [speed, setSpeed] = useState(info.speed);
  const current = useRef(0);
  const graph = useRef(null);
  const cursor = useRef(null);
  const readout = useRef(null);
  const maximum = info.volumeRange[1];
  const curve = useMemo(() => Array.from({ length: 201 }, (_, i) =>
    i * 2 + "," + (52 - 47 * cycleAt(id, i / 200, volume).change / maximum)).join(" "), [id, maximum, volume]);

  const sample = useCallback(value => {
    const point = cycleAt(id, value, volume);
    current.current = value;
    setPhase(point.index);
    onSample(point);
    const amount = Math.round(point.change) + " mL";
    readout.current.textContent = amount;
    graph.current.value = value;
    graph.current.setAttribute("aria-valuetext", info.phases[point.index].label + ", " + amount);
    cursor.current.setAttribute("transform", "translate(" + value * 400 + " 0)");
    cursor.current.lastElementChild.setAttribute("cy", 52 - 47 * point.change / maximum);
  }, [id, info, maximum, onSample, setPhase, volume]);

  // Seek in normalized cycle time, so changes to rate or depth preserve
  // the exact point under inspection, including when playback is paused.
  useEffect(() => {
    current.current = command.start;
    setPlaying(command.playing);
  }, [command]);
  useEffect(() => {
    sample(current.current);
    if (!playing) return;
    let request;
    let before = performance.now();
    function tick(now) {
      const elapsed = Math.max(0, Math.min(now - before, 160));
      before = now;
      if (!document.hidden) sample((current.current + elapsed * speed * rate / 60000) % 1);
      request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [playing, command, sample, speed, rate]);

  return <div className="atlas-monitor">
    <div className="atlas-monitor-summary">
      <strong>{info.phases[phase].label} · {info.phases[phase].cue}</strong>
      <span>{info.trace}</span>
      <samp ref={readout}/>
    </div>
    <div className="atlas-cycle-track">
      <svg aria-hidden="true" viewBox="0 0 400 56" preserveAspectRatio="none">
        {[5, 28.5, 52].map(y => <path key={y} d={"M0 " + y + " h400"} stroke="#2f4059"/>)}
        {info.phases.slice(1).map(item => (
          <path key={item.label} d={"M" + item.start * 400 + " 0v56"} stroke="#60718d" strokeDasharray="3 3"/>
        ))}
        <polygon points={"0,52 " + curve + " 400,52"} fill="#5ee6ca22"/>
        <polyline points={curve} fill="none" stroke="#60eacf" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        <g ref={cursor} fill="#ffd69e">
          <path d="M0 0v56" stroke="#ffd69e" strokeWidth="1.4" vectorEffect="non-scaling-stroke"/>
          <circle r="3.5"/>
        </g>
      </svg>
      <input ref={graph} type="range" min="0" max="1" step=".005" aria-label="Cycle position"
        onChange={event => { setPlaying(false); sample(Number(event.target.value)); }}/>
    </div>
    <div className="atlas-transport">
      <button className="atlas-btn" type="button" onClick={() => setPlaying(!playing)}>
        {playing ? <Pause size={14} fill="currentColor"/> : <Play size={14} fill="currentColor"/>}
        {playing ? "Pause" : "Play"}
      </button>
      <span>Drag the curve to inspect one {info.unit}.</span>
      <select value={speed} onChange={e => setSpeed(Number(e.target.value))} aria-label="Simulation speed">
        {[.1,.25,.5,1].map(n => <option value={n} key={n}>{n}×</option>)}
      </select>
    </div>
  </div>;
}

export function CycleLesson({ id, settings, setSettings, setCommand, phase }) {
  const info = cycles[id];
  const { rate, volume } = settings;
  function setting(key, unit) {
    const [min, max, step] = info[key + "Range"];
    return <label>
      <span>{info[key]}</span><samp>{settings[key]} {unit}</samp>
      <input type="range" value={settings[key]} min={min} max={max} step={step}
        aria-label={info[key]} aria-valuetext={settings[key] + " " + unit}
        onChange={event => setSettings({ ...settings, [key]: Number(event.target.value) })}/>
    </label>;
  }
  const delta = perMinute(settings) - perMinute(info.defaults);
  return <>
    <div className="atlas-tune">
      <div>
        <SlidersHorizontal size={15}/> {info.title}
        <button type="button" className="atlas-btn" aria-label="Reset simulation" title="Reset simulation"
          onClick={() => { setSettings(info.defaults); setCommand({ start: 0, playing: false }); }}>
          <RotateCcw size={15}/>
        </button>
      </div>
      {setting("rate", info.unit + "s/min")}
      {setting("volume", "mL/" + info.unit)}
      <div className="atlas-result">
        <b>{info.output}</b>
        <output>{perMinute(settings).toFixed(2)} L/min</output>
        <span>{rate} × {volume} mL = {rate * volume} mL/min</span>
        <span>{delta === 0 ? "Starting value" :
          (delta > 0 ? "+" : "−") + Math.abs(delta).toFixed(2) + " L/min from start"}</span>
      </div>
      <p>{info.measure}. Change one setting while holding the other steady.</p>
    </div>
    <h4>Pause at a phase</h4>
    <ol>{info.phases.map((item, i) => (
      <li key={item.label} aria-current={phase === i ? "step" : undefined}>
        <button type="button" onClick={() => {
          const next = info.phases[i + 1]?.start ?? 1;
          setCommand({ start: (item.start + next) / 2, playing: false });
        }}><strong>{item.label}</strong>{item.detail}</button>
      </li>
    ))}</ol>
    <a className="atlas-reading" href={info.source} target="_blank" rel="noreferrer">
      {info.output} · NCBI <ArrowUpRight size={15}/>
    </a>
  </>;
}

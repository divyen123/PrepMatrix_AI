import { useMemo, useState } from "react";
import { Activity, Info, SlidersHorizontal, X } from "lucide-react";
import { buildWaveTrace, DEFAULT_WAVE, WAVE_PRESETS } from "../utils/waveLab.js";
import ExperimentStage from "./ExperimentStage";
import { createWaveScene } from "./waveScene.js";
import "./WaveLab.css";

const inputs = [
  ["frequency", "Frequency", 1, 6, 1, "Hz"],
  ["amplitude", "Amplitude", .25, 1.5, .05, "V"],
  ["attenuation", "Attenuation", 0, 90, 5, "%"],
  ["noise", "Noise", 0, 1, .05, "V"],
];

function waveDiagram({ frame, selected, inspect }) {
  const { points } = frame.trace;
  const sample = selected?.startsWith("sample-") && frame.trace.samples[Number(selected.slice(7))];
  return (
    <div className="wave-diagram">
      {["sent", "received"].map(key => (
        <button type="button" className="pl-btn" key={key}
          aria-pressed={selected === key} onClick={() => inspect(key)}>
          {key === "sent" ? "Sent" : "Received"}
          <svg viewBox="0 0 480 98" aria-hidden="true">
            <path d="M0 49 H480" fill="none" stroke="#436081"/>
            <polyline points={points.map(p => p.t * 480 + "," + (49 - p[key] * 19)).join(" ")}
              fill="none" stroke={key === "sent" ? "#5ce9cf" : "#89acff"} strokeWidth="3"/>
            {frame.showReference && key === "received" &&
              <polyline points={points.map(p => p.t * 480 + "," + (49 - p.attenuated * 19)).join(" ")}
                fill="none" stroke="#ffcb71" strokeWidth="2" strokeDasharray="6 4"/>}
            {sample && <circle cx={sample.t * 480} cy={49 - sample[key] * 19} r="6" fill="#ffcb71"/>}
          </svg>
        </button>
      ))}
    </div>
  );
}

function WaveInspection({ selected, trace, inspect }) {
  const { digital, samples, settings, peak } = trace;
  const index = Number(selected.split("-")[1]);
  const sample = samples[index];
  let heading, body;
  if (sample) {
    heading = "Bit " + (index + 1) + (sample.error ? " · Error" : " · Match");
    body = "The sender encoded " + sample.sentBit + ". At " + (sample.t * 1000).toFixed(1) +
      " ms the receiver sampled " + sample.received.toFixed(3) + " V. The zero threshold gives " + sample.receivedBit + ".";
  } else if (selected === "sent") {
    heading = "Sent signal";
    body = "This one-second trace repeats every " + (1000 / settings.frequency).toFixed(1) +
      " ms. " + (digital ? "The positive and negative halves encode 1 and 0." :
        "The peak is " + settings.amplitude.toFixed(2) + " V above the zero line.");
  } else {
    heading = "Received signal";
    body = "After loss, the peak is " + peak.toFixed(2) + " V before noise. " +
      (digital ? "Select a sample dot to see how the receiver chooses a bit." :
        "Both panels use the same voltage scale so you can compare the traces.");
  }
  return <div className="pl-detail wave-inspection" aria-live="polite">
    <h4><Info size={16}/>{heading}
      <button type="button" className="pl-btn pl-quiet" aria-label="Clear selection" onClick={() => inspect(null)}><X size={15}/></button>
    </h4>
    <p>{body}</p>
  </div>;
}

function WaveDetails({ frame, inspect, selected, change }) {
  const { settings, digital, samples, errors, peak } = frame.trace;
  return (
    <div className="wave-details">
      {selected && <WaveInspection selected={selected} trace={frame.trace} inspect={inspect}/>}
      <section className="pl-detail wave-settings" aria-label="Signal settings">
        <h4><SlidersHorizontal size={16}/>Signal settings</h4>
        {inputs.map(([key, name, min, max, step, unit]) => {
          const display = (unit === "V" ? settings[key].toFixed(2) : settings[key]) + (unit === "%" ? "" : " ") + unit;
          return <label key={key}>{name}
            <input type="range" aria-label={name} min={min} max={max} step={step}
              value={settings[key]} aria-valuetext={display} onChange={e => change({ [key]: Number(e.target.value) })}/>
            <samp>{display}</samp>
          </label>;
        })}
      </section>
      <section className="pl-detail wave-results" aria-label="Signal comparison">
        <h4><Activity size={16}/>{digital ? "Decoded bits" : "Peak before noise"}
          {digital && <samp data-error={errors > 0}>{errors} of {samples.length} incorrect</samp>}
        </h4>
        {digital ? <>
          <div className="wave-bits">
            <div><span>Sent</span><span>Read</span></div>
            {samples.map((p, i) => <button type="button" className="pl-btn" key={i}
              data-error={p.error} aria-pressed={selected === "sample-" + i}
              aria-label={"Inspect bit " + (i + 1) + ", sent " + p.sentBit + ", read " + p.receivedBit}
              onClick={() => inspect("sample-" + i)}>
              <samp>{p.sentBit}</samp><samp>{p.receivedBit}</samp>
            </button>)}
          </div>
          <p>Select a column to inspect the sample at the center of that bit.</p>
        </> : <>
          {[["Sent", settings.amplitude], ["Received", peak]].map(([name, value]) => (
            <div className="wave-peak" key={name}>
              {name}<span><i style={{ width: value / 1.5 * 100 + "%" }}/></span><samp>{value.toFixed(2)} V</samp>
            </div>
          ))}
          <p>The gold probes follow one second of signal in slow motion. Compare the voltages at the same instant.</p>
        </>}
      </section>
    </div>
  );
}

export default function WaveLab({ speed, setSpeed }) {
  const [settings, setSettings] = useState(DEFAULT_WAVE);
  const frames = useMemo(() => buildWaveTrace(settings), [settings]);
  const change = values => setSettings(current => ({ ...current, ...values }));
  return (
    <ExperimentStage title="Signal transmission" summary="One second of signal" frames={frames} keepStepOnChange
      speed={speed} setSpeed={setSpeed} createScene={createWaveScene} diagram={waveDiagram}
      onReset={() => setSettings(DEFAULT_WAVE)}
      controls={<div className="wave-controls">
        <div className="pl-options" role="group" aria-label="Signal type">
          {["analog", "digital"].map(mode => <button type="button" className="pl-btn" key={mode}
            aria-pressed={settings.mode === mode} onClick={() => change({ mode })}>
            {mode === "analog" ? "Analog" : "Digital"}
          </button>)}
        </div>
        {WAVE_PRESETS.map(({ title, attenuation, noise }) => <button type="button" className="pl-btn" key={title}
          aria-pressed={settings.attenuation === attenuation && settings.noise === noise}
          onClick={() => change({ attenuation, noise })}>{title}</button>)}
      </div>}
      details={context => <WaveDetails {...context} change={change}/>}/>
  );
}

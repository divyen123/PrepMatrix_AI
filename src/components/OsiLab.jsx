import { useMemo } from "react";
import { ArrowRight, Check, Layers3, Mail } from "lucide-react";
import { buildOsiTrace, OSI_LAYERS } from "../utils/osiLab.js";
import { createOsiScene } from "./osiScene.js";
import ExperimentStage from "./ExperimentStage";
import "./OsiLab.css";

function OsiDetails({ frame, selected, inspect, seek, step }) {
  const { number, fields, layer, sending, size, unit } = frame;
  const focus = fields.find(field => field.label === selected);
  const count = number === 1 ? size * 8 + " bits" : size + (size === 1 ? " byte" : " bytes");
  return (
    <>
      <section className="pl-detail osi-fields">
        <h4><Layers3 size={16}/>Layer {number} · {layer.name}</h4>
        <div className="osi-key"><span>{layer.example}</span><span>{unit} · {count}</span></div>
        <div className="osi-strip" aria-label="Data layout">
          {fields.map(field => (
            <i key={field.label} data-focus={focus === field || undefined}
              style={{ background: OSI_LAYERS[7-field.layer].color, flexGrow: field.size }}/>
          ))}
        </div>
        <div className="osi-fields-list">
          {fields.map(field => (
            <button type="button" key={field.label} className="pl-btn" aria-pressed={focus === field}
              style={{ "--field": OSI_LAYERS[7-field.layer].color }}
              onClick={() => inspect(focus === field ? null : field.label)}>
              <i/>{field.label}<samp>{field.size} B</samp>
            </button>
          ))}
        </div>
        {focus ? <p>{focus.detail}</p> : <p>
          {sending ? "PC A sends" : "PC B receives"} <samp className="osi-text">“{frame.text}”</samp>.
          {" "}Select a field to inspect it.
        </p>}
        {(number === 6 || number === 1 || focus?.label === "Data") && <div className="osi-bits">
          <span>Payload in UTF-8</span>
          <code>{Array.from(new TextEncoder().encode(frame.text), byte =>
            byte.toString(2).padStart(8, "0")).join(" ") || "No bytes"}</code>
        </div>}
      </section>
      <section className="pl-detail osi-guide">
        <h4>Follow the data</h4>
        <div className="osi-sides">
          <button type="button" className="pl-btn" aria-pressed={sending} onClick={() => seek(0)}>Wrap at PC A</button>
          <ArrowRight size={16}/>
          <button type="button" className="pl-btn" aria-pressed={!sending} onClick={() => seek(7)}>Unwrap at PC B</button>
        </div>
        <p>{step === 13 ? "The message has arrived. " : ""}OSI groups network functions into seven layers. This example uses one app for the top three layers.</p>
      </section>
    </>
  );
}

function Diagram({ step, seek }) {
  return <div className="osi-diagram">
    {["Sender", "Receiver"].map((name, side) => (
      <div key={name}>
        <strong>{name}</strong>
        {OSI_LAYERS.map((layer, i) => {
          const index = side ? 13 - i : i;
          return <button type="button" className="pl-btn" key={layer.name}
            aria-pressed={step === index} onClick={() => seek(index)}>{7 - i} · {layer.name}</button>;
        })}
      </div>
    ))}
  </div>;
}

export default function OsiLab({ speed, setSpeed, message, onMessage }) {
  const frames = useMemo(() => buildOsiTrace(message), [message]);
  return (
    <ExperimentStage title="OSI model" summary="Seven layers from sender to receiver"
      frames={frames} speed={speed} setSpeed={setSpeed} keepStepOnChange
      createScene={createOsiScene} diagram={Diagram} details={OsiDetails}
      onReset={() => onMessage("Hello")}
      controls={({frame}) => <>
        <label className="osi-message"><Mail size={15}/>Message
          <input aria-label="Message" maxLength={24} type="text" value={message}
            onChange={e => onMessage(e.target.value)}/>
        </label>
        {frame.delivered ?
          <span className="osi-receipt"><Check size={16}/>PC B received <samp>{message || "Empty message"}</samp></span> :
          <span className="osi-status" style={{color: frame.layer.color}}>
            {frame.sending ? "PC A" : "PC B"} · L{frame.number} · {frame.action}
          </span>}
      </>}/>
  );
}

import { useMemo, useState } from "react";
import { ArrowLeftRight, Clock3, Info, Mail, TriangleAlert, X } from "lucide-react";
import ExperimentStage from "./ExperimentStage";
import { buildTransportTrace, byteRange, transportDefaults, units } from "../utils/transportLab.js";
import { createTransportScene } from "./transportScene.js";
import "./TransportLab.css";

const conditions = [
  ["loss", "Packet loss", <TriangleAlert size={15}/>, "Drop transmission 2 on both paths"],
  ["delay", "Delay", <Clock3 size={15}/>, "Delay transmission 1 on both paths"],
  ["reorder", "Reorder", <ArrowLeftRight size={15}/>, "Let 4 arrive before 3 on both paths"],
];

function partInfo(selected, frame) {
  if (!selected) return ["Try an experiment", "Turn on reordering and follow block 4. Can the TCP app read it while block 3 is in transit? Select a block to check its state."];
  const [protocol, item] = selected.split("-");
  const tcp = protocol === "TCP";
  if (!item) return tcp
    ? ["Transmission Control Protocol", "TCP uses byte sequence numbers, acknowledgments and retransmissions to provide a reliable, ordered stream. An app may read a different number of bytes each time."]
    : ["User Datagram Protocol", "UDP delivers individual datagrams without guaranteeing arrival or order. These numbers come from our example app. UDP adds no sequence numbers."];
  if (item === "sender") return [protocol + " sender", tcp
    ? "The sender keeps track of unacknowledged bytes. When the timer expires, it retransmits the earliest unacknowledged segment in this example."
    : "The app sends four datagrams. UDP does not keep copies for automatic retransmission."];
  if (item === "receiver") return [protocol + " receiver", tcp
    ? "This receiver stores out-of-order bytes and acknowledges the next byte it expects. The app can only read up to the first gap."
    : "Each datagram is available as a separate message as soon as it arrives. This app reads them in arrival order."];
  const id = Number(item);
  const { status, slot } = frame.states[protocol][id - 1];
  const details = {
    ready: "Waiting at the sender. Both paths start with four blocks of 100 bytes.",
    delayed: "This block is still crossing the network. It has not reached the receiving app.",
    lost: tcp ? "The first copy was dropped. Later bytes must wait until this gap is filled."
      : "This datagram was dropped. UDP does not automatically retransmit it.",
    buffered: "These bytes reached TCP but the app cannot read them yet. TCP is waiting for byte " + (frame.bytes + 1) + ".",
    delivered: tcp ? "These bytes are available to the app in order, as part of a continuous stream."
      : "This was arrival " + (slot + 1) + ". The receiving app can read it as a separate 100-byte message.",
  };
  const content = frame.parts[id - 1];
  return [tcp ? "TCP · Bytes " + byteRange(id) : "UDP · Datagram " + id,
    (content ? "This part carries “" + content + "”. " : "This part contains only padding. ") + details[status]];
}

function Outcome({ frame, selected, inspect }) {
  const [title, description] = partInfo(selected, frame);
  return (
    <div className="transport-panel">
      <div className="pl-detail" aria-live="polite">
        <h4><Info size={16}/>{title}
          {selected && <button type="button" className="pl-btn pl-quiet" aria-label="Clear selection" onClick={() => inspect(null)}><X size={16}/></button>}
        </h4>
        <p>{description}</p>
      </div>
      <section className="transport-outcome" aria-label="Receiver state">
        <strong>After this step</strong>
        <div className="transport-summary">
          <span>TCP · App can read</span><samp>{frame.bytes} / 400 bytes</samp>
        </div>
        <div className="transport-slots">
          {units.map(id => (
            <button key={id} type="button" className="pl-btn"
              data-status={frame.states.TCP[id - 1].status}
              aria-pressed={selected === "TCP-" + id}
              onClick={() => inspect("TCP-" + id)}>{byteRange(id)}</button>
          ))}
        </div>
        <p>{frame.buffered.length
          ? frame.buffered.length * 100 + " bytes buffered · Waiting for byte " + (frame.bytes + 1)
          : "No bytes buffered out of order"}</p>
        <div className="transport-text" data-success={frame.bytes === 400 || undefined}>
          {frame.bytes === 400 ? "✓ Received" : "Readable text"}<samp>{frame.readable.TCP || "—"}</samp>
        </div>
        <div className="transport-summary udp">
          <span>UDP · Arrival order</span><samp>{frame.datagrams.length} / 4 datagrams</samp>
        </div>
        <div className="transport-slots udp">
          {units.map(n => {
            const id = frame.datagrams[n - 1];
            return <button key={n} type="button" className="pl-btn" disabled={!id}
              data-status={id ? "delivered" : "empty"}
              aria-pressed={selected === "UDP-" + id}
              aria-label={id ? "Inspect datagram " + id : "Waiting for a datagram"}
              onClick={() => inspect("UDP-" + id)}>{id ?? "—"}</button>;
          })}
        </div>
        <p>{frame.states.UDP[1].status === "lost" ? "Datagram 2 lost · No automatic retry" : "Each datagram carries one message"}</p>
        <div className="transport-text" data-success={frame.datagrams.join("") === "1234" || undefined}>
          {frame.datagrams.join("") === "1234" ? "✓ Received" : "As received"}<samp>{frame.readable.UDP || "—"}</samp>
        </div>
      </section>
    </div>
  );
}

function Diagram({ frame, selected, inspect }) {
  return ["TCP", "UDP"].map(protocol => (
    <div className="transport-flat" key={protocol}>
      <button type="button" className="pl-btn pl-quiet" onClick={() => inspect(protocol)}>{protocol}</button>
      {frame.states[protocol].map(({ status }, index) => {
        const id = protocol + "-" + (index + 1);
        return <button type="button" key={id} className="pl-btn" aria-pressed={id === selected} onClick={() => inspect(id)}>
          {index + 1}<small>{status}</small>
        </button>;
      })}
    </div>
  ));
}

export default function TransportLab({ speed, setSpeed, message, onMessage }) {
  const [options, setOptions] = useState(transportDefaults);
  const frames = useMemo(() => buildTransportTrace(options, message), [options, message]);
  return (
    <ExperimentStage title="TCP vs UDP" summary="Same data, two delivery methods"
      frames={frames} speed={speed} setSpeed={setSpeed} createScene={createTransportScene}
      onReset={() => { setOptions(transportDefaults); onMessage("Hello"); }} diagram={Diagram} details={Outcome}
      controls={<><label className="transport-message"><Mail size={15}/>Message
        <input type="text" maxLength={24} value={message} aria-label="Message"
          onChange={e => onMessage(e.target.value)}/>
      </label>
      <div className="transport-options" role="group" aria-label="Network conditions">
        {conditions.map(([key, label, icon, hint]) => (
          <button type="button" className="pl-btn" key={key} title={hint} aria-pressed={options[key]}
            onClick={() => setOptions(prev => ({ ...prev, [key]: !prev[key] }))}>
            {icon}{label}
          </button>
        ))}
      </div></>}/>
  );
}

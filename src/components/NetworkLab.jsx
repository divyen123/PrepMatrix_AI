import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, Cable, Check, Crosshair, Info, Mail, MousePointer2, PackageOpen, X,
} from "lucide-react";
import { buildNetworkTrace, buildTcpExchange, NETWORK_LABS, TCP_PHASES } from "../utils/networkLab.js";
import { buildSignalTrace, SIGNAL_LAB } from "../utils/signalLab.js";
import LabTransport from "./LabTransport";
import { createNetworkScene } from "./networkScene.js";
import "./NetworkLab.css";

const lessons = [
  ...NETWORK_LABS, SIGNAL_LAB,
  { id: "osi", title: "OSI model", component: lazy(() => import("./OsiLab")) },
  { id: "transport", title: "TCP vs UDP", component: lazy(() => import("./TransportLab")) },
  { id: "routing", title: "Routing", component: lazy(() => import("./RoutingLab")) },
  { id: "waves", title: "Transmission", component: lazy(() => import("./WaveLab")) },
];
const shortTitles = { routed: "Routed", tcp: "Handshake", signals: "Bits & parity", waves: "Waves" };

export default function NetworkLab({ session, setSession, speed, setSpeed }) {
  const current = lessons.find(lesson => lesson.id === session.id);
  const Experiment = current.component;
  return (
    <>
      <nav className="net-lessons pl-options" aria-label="Network lesson">
        {lessons.map(lesson => (
          <button type="button" key={lesson.id} className="pl-btn" aria-pressed={lesson === current}
            aria-label={lesson.title} title={lesson.description || lesson.title}
            onClick={event => {
              if (lesson === current) return;
              event.currentTarget.closest(".pl-shell").scrollTop = 0;
              setSession({ id: lesson.id, message: session.message, step: 0 });
            }}>
            <span>{lesson.title}</span><b>{shortTitles[lesson.id] || lesson.title}</b>
          </button>
        ))}
      </nav>
      {Experiment ? (
        <Suspense fallback={<div role="status" className="pl-loading">Opening {current.title}…</div>}>
          <Experiment speed={speed} setSpeed={setSpeed} message={session.message}
            onMessage={message => setSession(state => ({ ...state, message }))}/>
        </Suspense>
      ) : (
        <PacketLab key={session.id} session={session} setSession={setSession} lesson={current} speed={speed} setSpeed={setSpeed}/>
      )}
    </>
  );
}

function JourneyCaption({ frame, message, inspect }) {
  const { packet, phase, received, connected } = frame;
  const tcp = packet.protocol === "TCP";
  const reverse = phase === 1 || phase === 4;
  const delivered = received != null;
  const label = delivered ? "PC B received" : connected ? "Connected" :
    tcp ? TCP_PHASES[phase].label + (reverse ? " · B → A" : " · A → B") : "PC A → PC B";
  const text = delivered ? received : connected ? "Ready for data" :
    tcp && phase < 3 ? TCP_PHASES[phase].hint : message;
  return (
    <button type="button" className="pl-btn net-caption" data-received={delivered || undefined}
      aria-label={"Inspect " + label + " " + text}
      onClick={() => inspect(delivered ? "received" : tcp && phase < 3 ? "TCP" : "data")}>
      <strong>{delivered && <Check size={14}/>}{label}</strong>
      <span>{text || "Empty message"}</span>
    </button>
  );
}

function NetworkStage({ devices, frame, selected, inspect, playing, speed, advance, camera, flat, onError, message, overview }) {
  const host = useRef(null);
  const scene = useRef(null);
  const progress = useRef(0);
  const topology = devices.length;
  const moving = frame.from !== frame.to;

  useLayoutEffect(() => {
    if (flat) return;
    try {
      scene.current = createNetworkScene(host.current, inspect, onError);
    } catch {
      onError();
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, [topology, flat, inspect, onError]);

  useLayoutEffect(() => {
    scene.current?.reset();
  }, [camera]);

  useLayoutEffect(() => {
    scene.current?.select(selected);
  }, [selected, topology]);

  useLayoutEffect(() => {
    progress.current = 0;
    scene.current?.route(frame, message);
  }, [frame, message]);

  // Use a single clock for the packet and the written step. Pausing or
  // changing speed leaves the envelope at its exact position on the wire.
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Overview keeps one explanation for the entire trip and lets the
    // envelope travel continuously. Detailed mode gives every hop reading time.
    const duration = moving ? (overview ? 1250 : frame.signal ? 1850 : 4100) : 4400;
    const sample = t => scene.current?.sample(reduced ? .5 : t);
    if (!playing) {
      if (!progress.current) {
        // A manually chosen link is easiest to see halfway along the wire.
        // Resume there rather than sending the packet back to the first end.
        if (moving) progress.current = .5;
        sample(progress.current);
      }
      return;
    }
    let request, before = performance.now();
    function tick(now) {
      if (!document.hidden) {
        progress.current += Math.max(0, Math.min(240, now - before)) * speed / duration;
        if (!reduced) sample(Math.min(progress.current, 1));
      }
      before = now;
      if (progress.current >= 1) advance();
      else request = requestAnimationFrame(tick);
    }
    sample(progress.current);
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [frame, playing, speed, advance, moving, overview]);

  return (
    <div className="pl-stage net-stage" aria-label={frame.signal ? "Signal levels" : "Network topology"}>
      <div ref={host} className={flat ? "net-flat" : "net-scene"}>
        {flat && <span>WebGL unavailable · Interactive route</span>}
        {!frame.signal && <JourneyCaption frame={frame} message={message} inspect={inspect}/>}
        {!flat && frame.signal?.received.map((bit, i) => (
          <button type="button" key={i} className="pl-btn net-device net-bit" data-bit={i}
            aria-label={"Flip " + (i === 8 ? "parity bit" : "bit " + (i + 1))}
            aria-pressed={frame.signal.flip === i} data-live={frame.signal.index === i || undefined}
            onClick={() => inspect("bit-" + i)}>{i === 8 ? "P " : ""}{bit}</button>
        ))}
        {devices.map((device, index) => (
          <Fragment key={device.id}>
            {flat && index > 0 && <Cable size={15}/>}
            <button type="button" className="pl-btn net-device" data-device={device.id} data-kind={device.kind}
              aria-pressed={selected === device.id} data-live={frame.to === device.id || frame.from === device.id || undefined}
              data-received={device.id === "b" && frame.received != null || undefined}
              onClick={() => inspect(device.id)}>{device.name}
              {device.id === "b" && frame.received != null && <Check size={13} aria-hidden="true"/>}</button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function SignalFields({ signal, inspect }) {
  const { received, sent, index, flip } = signal;
  const done = index === 9;
  return (
    <section className="net-packet net-signal" aria-label="Signal details">
      <div className="net-packet-title"><Cable size={17}/>Binary signal<small>8 data bits + parity</small></div>
      <div className="net-word">
        <strong>Sent by PC A</strong>
        <div>{sent.map((bit, i) => <samp key={i}>{i === 8 && index < -1 ? "–" : bit}</samp>)}</div>
        <strong>Sampled by PC B</strong>
        <div>{received.map((bit, i) => (
          <samp key={i} data-current={i === index || undefined} data-error={i === flip && i <= index || undefined}>
            {i <= index ? bit : "·"}
          </samp>
        ))}</div>
        <strong>Flip a bit in transit</strong>
        <div>{sent.map((_, i) => (
          <button key={i} type="button" className="pl-btn" aria-label={"Toggle error at position " + (i + 1)}
            aria-pressed={i === flip} onClick={() => inspect("bit-" + i)}>{i === 8 ? "P" : i + 1}</button>
        ))}</div>
        <span data-error={flip !== null || undefined}>
          {done ? signal.valid ? "Byte accepted" : "Byte rejected" : flip === null ? "No errors" : "Error at position " + (flip + 1)}
        </span>
      </div>
    </section>
  );
}

const layers = {
  ethernet: ["Ethernet frame", "A MAC address identifies a network interface on the local link. A switch reads the destination MAC. A router creates a new frame for the next link."],
  ip: ["IPv4 packet", "There’s no address translation here, so both IP addresses stay the same. Each router reduces time to live (TTL) by one. When TTL reaches zero, the router discards the packet."],
  UDP: ["UDP datagram", "Ports identify the sending and receiving applications. UDP sends a datagram without first opening a connection or waiting for an acknowledgement."],
  TCP: ["TCP segment", "A sequence number locates bytes in a TCP stream. The acknowledgement number tells the peer which sequence number to send next. Each SYN consumes one number."],
  packet: ["Inside the packet", "The envelope represents a frame carrying an IPv4 packet. Select a row to explore its headers. Values in amber changed since the previous step."],
};

function PacketFields({ frame, previous, selected, inspect, delivered }) {
  const p = frame.packet;
  const tcp = p.protocol === "TCP";
  const changed = key => previous && p[key] !== previous[key];
  const pair = (label, left, right) => (
    <span className="net-pair">
      <span>{label}</span>
      <samp data-change={changed(left) || undefined}>{p[left]}</samp>
      <ArrowRight size={12} aria-hidden="true"/>
      <samp data-change={changed(right) || undefined}>{p[right]}</samp>
    </span>
  );
  const field = (key, heading, content) => (
    <button type="button" className="pl-btn net-field" aria-pressed={selected === key} onClick={() => inspect(key)}>
      <span className="net-field-heading">{heading}</span>{content}
    </button>
  );
  return (
    <section className="net-packet" aria-label="Packet details">
      <div className="net-packet-title"><PackageOpen size={17}/>{delivered ? "Received frame" : "Packet details"}
        <small>Source <ArrowRight size={13}/> Destination</small>
      </div>
      {field("ethernet", "Ethernet", pair("MAC", "sourceMac", "destinationMac"))}
      {field("ip", <>IPv4 <samp data-change={changed("ttl") || undefined}>TTL {p.ttl}</samp></>,
        pair("IP", "sourceIp", "destinationIp"))}
      {field(p.protocol, <>{p.protocol} {tcp && <samp data-change={changed("flags") || undefined}>{p.flags}</samp>}</>, <>
        {pair("Port", "sourcePort", "destinationPort")}
        {tcp && <span className="net-ack">
          <samp data-change={changed("seq") || undefined}>SEQ {p.seq}</samp>
          <samp data-change={changed("ack") || undefined}>ACK {p.ack ?? "—"}</samp>
        </span>}
      </>)}
      {(!tcp || p.payload) && field("data", "Payload", <samp className="net-message">{p.payload || "Empty message"}</samp>)}
    </section>
  );
}

function Inspection({ devices, selected, inspect, frame }) {
  const device = devices.find(d => d.id === selected);
  const link = selected?.startsWith("link-") ? Number(selected.slice(5)) : null;
  let [title, description] = layers[selected] || ["Inspect the network",
    "Select a device, cable or packet field to pause and explore it. Amber values show what changed in this step."];
  if (device) {
    title = device.name;
    description = device.description;
  } else if (frame.signal) {
    title = "Read the signal";
    description = "High means 1 and low means 0 in this simplified model. Select a column to flip one bit. Select it again to restore the signal.";
  } else if (link !== null) {
    title = devices[link].name + " ↔ " + devices[link + 1].name;
    description = "This Ethernet link carries frames between two interfaces. The transmitter encodes bits as signals on the cable. The receiver reconstructs the frame and checks it for errors.";
  } else if (selected === "received") {
    title = "PC B · Received message";
    description = "PC B’s app reads the original text. The binary groups below are its UTF-8 bytes.";
  } else if (selected === "data") {
    title = "Message as bits";
    description = frame.packet.payload ? "Each group below is one byte of your message encoded in UTF-8. A character can use more than one byte." : "This datagram carries no message bytes.";
  }
  return (
    <section className="pl-detail net-detail" data-open={!!selected || undefined} aria-label="Inspect the network" aria-live="polite">
      <h4><Info size={16}/>{title}
        {selected && <button type="button" className="pl-btn pl-quiet" aria-label="Clear selection"
          onClick={() => inspect(null)}><X size={15}/></button>}
      </h4>
      <p>{description}</p>
      {device?.interfaces.map(port => (
        <div key={port.name} className="net-interface"><span>{port.name}</span><samp>{port.ip}</samp><samp>{port.mac}</samp></div>
      ))}
      {(selected === "data" || selected === "received") && <code>{Array.from(new TextEncoder().encode(
        selected === "received" ? frame.received : frame.packet.payload), byte => byte.toString(2).padStart(8, "0")).join(" ")}</code>}
    </section>
  );
}

function PacketLab({ session, setSession, speed, setSpeed, lesson }) {
  const { id, message, step, flip = null } = session;
  const signals = id === SIGNAL_LAB.id;
  const panel = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(null);
  const [camera, setCamera] = useState(0);
  const [flat, setFlat] = useState(false);
  const [detailed, setDetailed] = useState(false);
  const { devices, frames } = useMemo(() => {
    if (signals) return buildSignalTrace(message, flip);
    if (id === "tcp") return buildTcpExchange(message);
    return buildNetworkTrace(id, message);
  }, [id, message, signals, flip]);
  const last = frames.length - 1;
  const frame = frames[step];
  const tcp = id === "tcp";
  const overview = tcp && !detailed;
  const explanation = overview && frame.from !== frame.to
    ? frames.find(f => f.phase === frame.phase) : frame;
  const delivery = signals ? (frame.signal.valid ? "Accepted" : "Rejected") :
    (tcp ? (frame.connected ? "Connected" : "Confirmed") : "Delivered");
  const name = key => devices.find(d => d.id === key).name;
  const unavailable = useCallback(() => setFlat(true), []);
  const inspect = useCallback(key => {
    setPlaying(false);
    if (key?.startsWith("bit-")) {
      const index = Number(key.slice(4));
      setSelected(null);
      setSession(current => ({ ...current, flip: current.flip === index ? null : index, step: index + 2 }));
      return;
    }
    setSelected(current => current === key ? null : key);
  }, [setSession]);
  useLayoutEffect(() => {
    panel.current.scrollTop = 0;
    if (!selected) return;
    // On phones the packet fields are below the controls. Keep the selected
    // field's explanation in view beneath the sticky lab switcher.
    const shell = panel.current.closest(".pl-shell");
    const offset = panel.current.querySelector(".net-detail").getBoundingClientRect().top
      - shell.querySelector(".pl-header").getBoundingClientRect().bottom;
    if (offset < 0) shell.scrollTop += offset;
  }, [id, selected, playing]);
  const advance = useCallback(() => {
    setSession(current => ({ ...current, step: Math.min(last, current.step + 1) }));
    if (step + 1 >= last) setPlaying(false);
  }, [last, setSession, step]);

  function seek(next) {
    setPlaying(false);
    setSelected(null);
    setSession({ ...session, step: next });
  }
  function play() {
    if (step === last) seek(0);
    setSelected(null);
    setPlaying(!playing);
  }
  function reset() {
    setPlaying(false);
    setSelected(null);
    setDetailed(false);
    setCamera(c => c + 1);
    setSession({ id, message: "Hello", step: 0 });
  }
  function edit(value) {
    setPlaying(false);
    setSelected(signals || tcp ? null : "data");
    setSession({ ...session, message: value, step: 0 });
  }

  return (
    <div className="pl-content net-lab">
      <section className="pl-workbench" aria-label="Computer networks simulation">
        <div className="pl-model">
          <div className="pl-model-bar">
            <div><strong>{lesson.title}</strong><span>{lesson.description}</span></div>
            {!flat && <button type="button" className="pl-btn pl-quiet" aria-label="Reset camera"
              title="Reset camera" onClick={() => setCamera(c => c + 1)}><Crosshair size={17}/></button>}
          </div>
          <NetworkStage devices={devices} frame={frame} selected={selected} inspect={inspect}
            playing={playing} speed={speed} advance={advance} camera={camera} flat={flat} onError={unavailable}
            message={message} overview={overview}/>
          {tcp ? <div className="net-phases" role="group" aria-label="Handshake phase">
            {TCP_PHASES.map(({ label, hint }, phase) => {
              const index = frames.findIndex(f => f.phase === phase);
              return <button type="button" key={label} className="pl-btn" title={hint} aria-label={label}
                aria-pressed={frame.phase === phase} disabled={index < 0} data-done={frame.phase > phase || undefined}
                onClick={() => seek(index)}>{label}</button>;
            })}
          </div> : <div className="pl-model-foot">
            <span><i/>{signals ? "High · 1" : "Active link"}</span>
            <span><i/>{signals ? "Sample" : "Packet"}</span>
            {signals && <span>P · Parity</span>}
            {!flat && <span className="pl-hint"><MousePointer2 size={13}/>Drag to rotate · Scroll to zoom</span>}
          </div>}
        </div>
        <div className="pl-operations net-actions">
          <label><Mail size={15}/>Message
            <input aria-label="Message" type="text" maxLength={24} value={message} placeholder="Type a message"
              onChange={event => edit(event.target.value)}/>
          </label>
          <div className="net-path">
            {step === last && (!signals || frame.signal.valid) && <Check size={15}/>}{name(frame.from)}
            {frame.to !== frame.from ? <><ArrowRight size={15}/>{name(frame.to)}</> :
              <span>{step === last ? delivery : frame.connected ? "Connected" : frame.received != null ? "Received" : "Ready"}</span>}
          </div>
        </div>
        <LabTransport step={step} last={last} speed={speed} setSpeed={setSpeed} playing={playing}
          play={play} seek={seek} reset={reset}/>
      </section>
      <aside className="pl-inspector" ref={panel} aria-label="Step by step">
        <div className="pl-explain" aria-live="polite" data-received={frame.received != null || undefined}>
          <div className="pl-counter">
            <span>{overview ? "Phase " + (frame.phase + 1) + " of " + (frames.at(-1).phase + 1) : "Step " + (step + 1) + " of " + (last + 1)}</span>
            {tcp ? <button type="button" className="pl-btn net-detail-toggle" aria-pressed={detailed}
              onClick={() => setDetailed(!detailed)}>Explain each hop</button> :
              <span>{signals ? "Even parity" : "UDP · IPv4"}</span>}
          </div>
          <h3>{explanation.title}</h3><p>{explanation.description}</p>
          {frame.received != null && <div className="net-receipt"><Check size={16}/>PC B received
            <samp>{frame.received || "Empty message"}</samp></div>}
        </div>
        {signals ? <SignalFields signal={frame.signal} inspect={inspect}/> :
          <PacketFields frame={frame} previous={frames[step - 1]?.packet} selected={selected} inspect={inspect} delivered={step === last}/>}
        <Inspection devices={devices} selected={selected} inspect={inspect} frame={frame}/>
      </aside>
    </div>
  );
}

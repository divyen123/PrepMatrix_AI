export const NETWORK_LABS = [
  { id: "routed", title: "Across networks", description: "Follow a message through two switches and two routers." },
  { id: "local", title: "Same LAN", description: "See why computers on one subnet can communicate through a single switch." },
  { id: "tcp", title: "TCP handshake", description: "Open a connection, send your message and confirm delivery." },
];

// The example uses RFC 5737 addresses and locally administered unicast MACs.
// Neighbor caches and switch tables start populated. No address translation.
function topology(local) {
  const pcA = {
    id: "a", name: "PC A", kind: "pc",
    description: "The sender uses its subnet mask to decide whether to address the Ethernet frame to the other PC or to its default gateway.",
    interfaces: [{ name: "LAN A", ip: "192.0.2.10", mac: "02:00:00:00:01:10" }],
  };
  const pcB = {
    id: "b", name: "PC B", kind: "pc",
    description: "The receiver checks the frame and IP packet. The transport protocol uses the port numbers to find the right application.",
    interfaces: [{
      name: local ? "LAN A" : "LAN B", ip: local ? "192.0.2.20" : "198.51.100.20", mac: "02:00:00:00:02:20",
    }],
  };
  const switchA = {
    id: "sa", name: "Switch A", kind: "switch",
    description: "This Layer 2 switch learns which port leads to each source MAC address. It looks up the destination MAC to forward a frame.",
    interfaces: [],
  };
  if (local) return [pcA, switchA, pcB];
  const routerA = {
    id: "ra", name: "Router A", kind: "router",
    description: "PC A’s default gateway links LAN A to the transit network. It reads the destination IP and reduces TTL to prevent packets from looping forever.",
    interfaces: [
      { name: "LAN A", ip: "192.0.2.1", mac: "02:00:00:00:01:01" },
      { name: "Transit", ip: "203.0.113.1", mac: "02:00:00:00:03:01" },
    ],
  };
  const routerB = {
    id: "rb", name: "Router B", kind: "router",
    description: "This router connects the transit link to LAN B. Each interface has its own IP and MAC address. PC B uses it as its default gateway.",
    interfaces: [
      { name: "LAN B", ip: "198.51.100.1", mac: "02:00:00:00:02:01" },
      { name: "Transit", ip: "203.0.113.2", mac: "02:00:00:00:03:02" },
    ],
  };
  const switchB = {
    id: "sb", name: "Switch B", kind: "switch",
    description: "This switch connects PC B to Router B. Its MAC address table already has entries for both, so it can send each frame out one port.",
    interfaces: [],
  };
  return [pcA, switchA, routerA, routerB, switchB, pcB];
}

// Revisit the same links from a different perspective on each TCP trip.
const outboundSteps = [
  ["Use the default gateway", "PC B is outside PC A’s subnet. PC A looks up Router A’s MAC in its ARP cache, a list of IP and MAC pairs. The packet still carries PC B’s IP."],
  ["Find the gateway’s port", "Switch A looks up the destination MAC in its table and forwards the frame to Router A. Both MAC addresses stay the same."],
  ["Route between networks", "Router A uses the destination IP to choose Router B. It reduces time to live (TTL) to 63, updates the IPv4 header checksum and builds a new frame."],
  ["Enter the destination LAN", "Router B connects directly to PC B’s subnet. It reduces TTL to 62 and puts the IP packet in a new frame addressed to PC B’s MAC."],
  ["Forward to the receiver", "Switch B sends the frame to PC B’s port. Only the two routers reduced TTL. The IP addresses stayed the same for this trip."],
];

const replySteps = [
  ["Reverse the endpoints", "PC B sends from port 443 to PC A’s original port. It uses Router B’s MAC for the first link back. This new packet starts with TTL 64."],
  ["Look up Router B", "Switch B already knows which port leads to Router B. It uses the frame’s destination MAC to send the reply through that port."],
  ["Follow the return route", "Router B looks up PC A’s IP. In this example its route leads back through Router A. It replaces both MAC addresses and reduces TTL to 63."],
  ["Address PC A", "Router A finds PC A on LAN A. It changes the destination MAC to PC A’s and reduces TTL to 62. The source IP still belongs to PC B."],
  ["Reach PC A", "Switch A forwards the reply to PC A. TCP reads the acknowledgment to learn the next byte PC B expects."],
];

const ackSteps = [
  ["Send the final ACK", "PC A has accepted PC B’s reply. It sends the final ACK toward its gateway so PC B can finish opening the connection."],
  ["Forward by MAC address", "Switch A forwards the frame to Router A. The TCP flags are for the endpoints. This switch only needs the destination MAC to choose a port."],
  ["Keep the ACK intact", "Router A reduces TTL to 63 and updates the IPv4 header checksum. The TCP acknowledgment stays at 501 as the frame crosses the transit link."],
  ["Cross onto LAN B", "Router B sends the packet toward PC B with TTL 62. The frame carries Router B’s source MAC, while the packet still carries PC A’s source IP."],
  ["Reach the listening host", "Switch B forwards the frame to PC B. TCP uses the endpoint IPs and ports to match the ACK to the pending connection."],
];

// Model one IP packet, with a separate step per physical link. Each router
// replaces the Ethernet header and reduces TTL by one (RFC 1812 §5.3.1).
function trip(path, transport, title, description) {
  const [source, nearSwitch, nextHop, farRouter, farSwitch] = path;
  const target = path.at(-1);
  const frames = [];
  let packet = {
    ...transport,
    sourceIp: source.interfaces[0].ip,
    destinationIp: target.interfaces[0].ip,
    sourceMac: source.interfaces[0].mac,
    destinationMac: nextHop.interfaces[0].mac,
    ttl: 64,
  };
  function step(from, to, title, description) {
    frames.push({ from: from.id, to: to.id, title, description, packet: { ...packet } });
  }

  step(source, source, title, description);
  if (nextHop === target) {
    step(source, nearSwitch, "Address PC B directly",
      "Both PCs share the 192.0.2.0/24 subnet. PC A finds PC B’s MAC address in its ARP cache and sends a frame onto the LAN.");
    step(nearSwitch, target, "Forward on the same LAN",
      "Switch A looks up PC B’s MAC and sends the frame to its port. No router is involved, so the time to live (TTL) stays at 64.");
    return frames;
  }

  const steps = source.id === "b" ? replySteps : transport.flags === "ACK" ? ackSteps : outboundSteps;
  step(source, nearSwitch, ...steps[0]);
  step(nearSwitch, nextHop, ...steps[1]);

  packet = {
    ...packet,
    sourceMac: nextHop.interfaces[1].mac,
    destinationMac: farRouter.interfaces[1].mac,
    ttl: packet.ttl - 1,
  };
  step(nextHop, farRouter, ...steps[2]);

  packet = {
    ...packet,
    sourceMac: farRouter.interfaces[0].mac,
    destinationMac: target.interfaces[0].mac,
    ttl: packet.ttl - 1,
  };
  step(farRouter, farSwitch, ...steps[3]);
  step(farSwitch, target, ...steps[4]);
  return frames;
}

export function buildNetworkTrace(id, payload = "Hello") {
  if (!NETWORK_LABS.some(lab => lab.id === id)) throw new RangeError("Unknown network lab");
  const devices = topology(id === "local");
  const frames = [];
  const sourcePort = 51234;
  const tcp = id === "tcp";
  if (tcp) {
    // A SYN uses one sequence number. This handshake sends no application
    // data, so the final pure ACK uses the next number (RFC 9293 §3.5).
    const client = { protocol: "TCP", payload: "", sourcePort, destinationPort: 443 };
    frames.push(...trip(devices, { ...client, flags: "SYN", seq: 100 },
      "SYN · Request a connection",
      "PC A sends SYN to start a connection. SYN means synchronize. The first sequence number is 100. Your message waits until both computers are ready."));
    const reply = { ...client, sourcePort: 443, destinationPort: sourcePort, flags: "SYN-ACK", seq: 500, ack: 101 };
    frames.push(...trip([...devices].reverse(), reply, "SYN-ACK · Reply to PC A",
      "PC B replies with two numbers. ACK 101 confirms it got PC A’s SYN and expects 101 next. PC B starts its own count at 500."));
    frames.push(...trip(devices, { ...client, flags: "ACK", seq: 101, ack: 501 },
      "ACK · Confirm the reply",
      "PC A sends ACK 501 to confirm PC B’s SYN. Each SYN uses one number, so the two sides can now start their data at 101 and 501."));
  } else {
    frames.push(...trip(devices, { protocol: "UDP", payload, sourcePort, destinationPort: 9000 },
      "Wrap the message",
      "UDP adds port numbers to the message. IPv4 adds the two PCs’ IP addresses. Ethernet wraps that packet in a frame for the first link."));
  }

  // The inspector retains the last received headers while explaining delivery.
  const { to, packet } = frames.at(-1);
  frames.push({
    from: to, to, packet: { ...packet },
    received: tcp ? undefined : payload,
    title: tcp ? "Connection established" : "Deliver the message",
    description: tcp
      ? "PC B receives the final ACK. Both endpoints now agree on their starting sequence numbers. The connection is ready to carry application data."
      : "PC B removes the Ethernet and IPv4 headers. UDP checks the datagram and delivers the message to the application listening on port 9000.",
  });
  return { devices, frames };
}

// The three handshake segments open a connection. Keep message transfer
// separate so the final handshake ACK is never mistaken for a data ACK.
export const TCP_PHASES = [
  { label: "SYN", hint: "Can we connect? I start at 100." },
  { label: "SYN-ACK", hint: "Yes. Next is 101. I start at 500." },
  { label: "ACK", hint: "I heard you. I expect 501." },
  { label: "Data", hint: "Here is my message." },
  { label: "Receipt", hint: "I received the bytes." },
];

export function buildTcpExchange(payload) {
  const { devices, frames } = buildNetworkTrace("tcp");
  const handshake = frames.at(-1);
  const bytes = new TextEncoder().encode(payload).length;
  const data = { protocol: "TCP", payload, flags: "PSH-ACK", seq: 101, ack: 501,
    sourcePort: 51234, destinationPort: 443 };
  // In this model a single data segment follows the handshake (RFC 9293
  // sections 3.4 and 3.5). Only the bytes advance the sequence space.
  const message = trip(devices, data, "Send the message",
    "The connection is open. TCP puts " + bytes + (bytes === 1 ? " byte" : " bytes") +
      " into a segment starting at 101. The ACK flag still acknowledges PC B’s SYN.");
  const receipt = { protocol: "TCP", payload: "", flags: "ACK", seq: 501, ack: 101 + bytes,
    sourcePort: 443, destinationPort: 51234 };
  const reply = trip([...devices].reverse(), receipt, "PC B receives the message",
    "PC B passes the bytes to its app. TCP sends back ACK " + receipt.ack +
      " because it counted " + bytes + " message bytes starting at 101.");
  const final = { from: "a", to: "a", packet: { ...reply.at(-1).packet },
    title: "PC A gets the acknowledgment",
    description: "ACK " + receipt.ack + " is the next byte PC B expects. This confirms receipt by TCP. It cannot tell PC A whether a person read the message." };
  const trace = frames.map(frame => ({
    ...frame, phase: ["SYN", "SYN-ACK", "ACK"].indexOf(frame.packet.flags),
    connected: frame === handshake,
  }));
  // An empty stream produces no data segment and no data acknowledgment.
  if (bytes) {
    trace.push(...message.map(frame => ({ ...frame, phase: 3 })));
    trace.push(...[...reply, final].map(frame => ({ ...frame, phase: 4, received: payload })));
  }
  return { devices, frames: trace };
}

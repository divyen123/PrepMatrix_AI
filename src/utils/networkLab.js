export const NETWORK_LABS = [
  { id: "routed", title: "Across networks", description: "Follow a message through two switches and two routers." },
  { id: "local", title: "Same LAN", description: "See why computers on one subnet can communicate through a single switch." },
  { id: "tcp", title: "TCP handshake", description: "Trace three messages that open a TCP connection." },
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
  ["Receive the SYN-ACK", "Switch A forwards the reply to PC A. The TCP segment still carries PC B’s starting sequence number and its acknowledgment of PC A’s SYN."],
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

  const steps = transport.flags === "SYN-ACK" ? replySteps : transport.flags === "ACK" ? ackSteps : outboundSteps;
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
      "PC A asks to open a TCP connection to port 443 on PC B. Its SYN announces a starting sequence number of 100. No application data travels yet."));
    const reply = { ...client, sourcePort: 443, destinationPort: sourcePort, flags: "SYN-ACK", seq: 500, ack: 101 };
    frames.push(...trip([...devices].reverse(), reply, "SYN-ACK · Reply to PC A",
      "PC B acknowledges the SYN with 101, the next number it expects. It sends its own SYN with sequence 500 in a fresh packet going back to PC A."));
    frames.push(...trip(devices, { ...client, flags: "ACK", seq: 101, ack: 501 },
      "ACK · Confirm the reply",
      "PC A acknowledges PC B’s SYN with 501. Each SYN uses one sequence number, so PC A’s own sequence number is now 101."));
  } else {
    frames.push(...trip(devices, { protocol: "UDP", payload, sourcePort, destinationPort: 9000 },
      "Wrap the message",
      "UDP adds port numbers to the message. IPv4 adds the two PCs’ IP addresses. Ethernet wraps that packet in a frame for the first link."));
  }

  // The inspector retains the last received headers while explaining delivery.
  const { to, packet } = frames.at(-1);
  frames.push({
    from: to, to, packet: { ...packet },
    title: tcp ? "Connection established" : "Deliver the message",
    description: tcp
      ? "PC B receives the final ACK. Both endpoints now agree on their starting sequence numbers. The connection is ready to carry application data."
      : "PC B removes the Ethernet and IPv4 headers. UDP checks the datagram and delivers the message to the application listening on port 9000.",
  });
  return { devices, frames };
}

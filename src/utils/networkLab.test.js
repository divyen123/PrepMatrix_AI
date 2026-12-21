import assert from "node:assert/strict";
import test from "node:test";
import { buildNetworkTrace, buildTcpExchange, NETWORK_LABS } from "./networkLab.js";

test("TCP opens the connection before sending bytes and acknowledges exactly those UTF-8 bytes", () => {
  for (const payload of ["", "a", "🌐", "Hi 💡"]) {
    const { frames } = buildTcpExchange(payload);
    const handshake = frames.filter(f => f.phase < 3);
    assert.ok(handshake.every(f => !f.packet.payload && !f.received));
    assert.ok(handshake.at(-1).connected);
    if (!payload) {
      assert.equal(frames.length, handshake.length);
      continue;
    }
    const data = frames.filter(f => f.phase === 3);
    assert.equal(data[0].from, "a");
    assert.equal(data.at(-1).to, "b");
    assert.ok(data.every(f => f.packet.payload === payload && f.packet.seq === 101 && !f.received));
    const receipt = frames.filter(f => f.phase === 4);
    assert.equal(receipt[0].from, "b");
    assert.equal(receipt.at(-1).to, "a");
    for (const { packet, received } of receipt) {
      assert.equal(received, payload);
      assert.equal(packet.payload, "");
      assert.equal(packet.flags, "ACK");
      assert.equal(packet.sourcePort, 443);
      assert.equal(packet.seq, 501);
      assert.equal(packet.ack, 101 + new TextEncoder().encode(payload).length);
    }
  }
});

test("all lessons have inspectable devices and a continuous route with no skipped links", () => {
  assert.deepEqual(NETWORK_LABS.map(lab => lab.id), ["routed", "local", "tcp"]);
  for (const { id } of NETWORK_LABS) {
    const { devices, frames } = buildNetworkTrace(id);
    const ids = devices.map(device => device.id);
    assert.deepEqual(ids, id === "local" ? ["a", "sa", "b"] : ["a", "sa", "ra", "rb", "sb", "b"]);
    const addresses = devices.flatMap(device => device.interfaces);
    for (const key of ["ip", "mac"]) {
      assert.equal(new Set(addresses.map(port => port[key])).size, addresses.length);
    }
    for (const device of devices) {
      assert.ok(device.description && device.name);
      assert.equal(device.interfaces.length, { pc: 1, switch: 0, router: 2 }[device.kind]);
    }
    assert.equal(frames[0].from, "a");
    assert.equal(frames[0].to, "a");
    assert.equal(frames.at(-1).from, "b");
    assert.equal(frames.at(-1).to, "b");
    assert.deepEqual(frames.at(-1).packet, frames.at(-2).packet);
    for (const [index, { from, to, title, description }] of frames.entries()) {
      assert.ok(title && description);
      assert.ok(ids.includes(from) && ids.includes(to));
      assert.ok(Math.abs(ids.indexOf(from) - ids.indexOf(to)) <= 1);
      if (index) assert.equal(frames[index - 1].to, from);
    }
  }
});

test("local delivery addresses PC B directly and switches leave the IP packet and MACs unchanged", () => {
  const { devices, frames } = buildNetworkTrace("local");
  const [source] = devices[0].interfaces;
  const [destination] = devices[2].interfaces;
  assert.deepEqual(frames.map(frame => frame.to), ["a", "sa", "b", "b"]);
  for (const { packet } of frames) {
    assert.equal(packet.sourceMac, source.mac);
    assert.equal(packet.destinationMac, destination.mac);
    assert.equal(packet.ttl, 64);
    assert.deepEqual(packet, frames[0].packet);
  }
});

test("UDP delivers exactly the supplied message without changing end-to-end IPs or ports", () => {
  for (const id of ["local", "routed"]) {
    assert.equal(buildNetworkTrace(id).frames[0].packet.payload, "Hello");
    for (const payload of ["", "hello", "hi 💡", "a < b & c"]) {
      const { devices, frames } = buildNetworkTrace(id, payload);
      for (const { packet } of frames) {
        assert.equal(packet.protocol, "UDP");
        assert.equal(packet.payload, payload);
        assert.equal(packet.sourceIp, devices[0].interfaces[0].ip);
        assert.equal(packet.destinationIp, devices.at(-1).interfaces[0].ip);
        assert.equal(packet.sourcePort, 51234);
        assert.equal(packet.destinationPort, 9000);
        assert.equal(packet.flags, undefined);
      }
    }
  }
});

test("routers rewrite both MACs and reduce TTL on the correct links in each direction", () => {
  for (const id of ["routed", "tcp"]) {
    const { devices, frames } = buildNetworkTrace(id);
    const [a] = devices[0].interfaces;
    const [lanA, transitA] = devices[2].interfaces;
    const [lanB, transitB] = devices[3].interfaces;
    const [b] = devices[5].interfaces;
    const forward = [
      ["a", "sa", a.mac, lanA.mac, 64],
      ["sa", "ra", a.mac, lanA.mac, 64],
      ["ra", "rb", transitA.mac, transitB.mac, 63],
      ["rb", "sb", lanB.mac, b.mac, 62],
      ["sb", "b", lanB.mac, b.mac, 62],
    ];
    const reverse = [
      ["b", "sb", b.mac, lanB.mac, 64],
      ["sb", "rb", b.mac, lanB.mac, 64],
      ["rb", "ra", transitB.mac, transitA.mac, 63],
      ["ra", "sa", lanA.mac, a.mac, 62],
      ["sa", "a", lanA.mac, a.mac, 62],
    ];
    const travel = frames.filter(frame => frame.from !== frame.to);
    assert.deepEqual(travel.map(({ from, to, packet }) => [
      from, to, packet.sourceMac, packet.destinationMac, packet.ttl,
    ]), id === "tcp" ? [...forward, ...reverse, ...forward] : forward);
  }
});

test("TCP sends SYN, SYN-ACK and ACK with matching acknowledgments, reverse endpoints and no data", () => {
  const { devices, frames } = buildNetworkTrace("tcp", "unused");
  const a = devices[0].interfaces[0].ip;
  const b = devices.at(-1).interfaces[0].ip;
  const starts = frames.slice(0, -1).filter(frame => frame.from === frame.to).map(frame => frame.packet);
  assert.deepEqual(starts.map(p => p.flags), ["SYN", "SYN-ACK", "ACK"]);
  const [syn, reply, ack] = starts;
  assert.equal(syn.ack, undefined);
  assert.equal(reply.ack, syn.seq + 1);
  assert.equal(ack.ack, reply.seq + 1);
  assert.equal(ack.seq, reply.ack);
  for (const { packet } of frames) {
    const reverse = packet.flags === "SYN-ACK";
    const start = starts.find(p => p.flags === packet.flags);
    assert.equal(packet.protocol, "TCP");
    assert.equal(packet.payload, "");
    assert.equal(packet.seq, start.seq);
    assert.equal(packet.ack, start.ack);
    assert.equal(packet.sourceIp, reverse ? b : a);
    assert.equal(packet.destinationIp, reverse ? a : b);
    assert.equal(packet.sourcePort, reverse ? 443 : syn.sourcePort);
    assert.equal(packet.destinationPort, reverse ? syn.sourcePort : 443);
  }
});

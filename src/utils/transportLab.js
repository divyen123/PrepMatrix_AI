// Four 100-byte ranges on an established TCP connection and four separate
// UDP datagrams. The numbers on UDP datagrams are application labels only.
// See RFC 9293 §§2.2, 3.4, RFC 6298 §5 and RFC 8085 §3.3.
export const units = [1, 2, 3, 4];
export const transportDefaults = { loss: true, delay: false, reorder: false };

export function byteRange(id) {
  return (id * 100 - 99) + "–" + (id * 100);
}

export function buildTransportTrace({ loss, delay, reorder }, message = "Hello") {
  // Simulate four fixed-width application records. Split at character
  // boundaries and pad each record so SEQ ranges remain easy to read.
  const chars = Array.from(message);
  const parts = units.map(n => chars.slice(
    Math.ceil((n - 1) * chars.length / 4), Math.ceil(n * chars.length / 4)).join(""));
  const frames = [];
  const tcp = [], udp = [];
  function step(title, description, action = "idle", id = null) {
    const previous = frames.at(-1);
    if (action === "arrive" || action === "retry") tcp.push(id);
    if (action === "arrive") udp.push(id);
    let count = 0;
    while (tcp.includes(count + 1)) count++;
    const buffered = tcp.filter(n => n > count).sort((a, b) => a - b);
    const states = {};
    for (const protocol of ["TCP", "UDP"]) {
      const delivered = protocol === "TCP" ? units.slice(0, count) : udp.slice();
      states[protocol] = units.map(n => {
        const position = delivered.indexOf(n);
        if (position >= 0) return { status: "delivered", slot: position };
        if (protocol === "TCP" && buffered.includes(n)) return { status: "buffered", slot: n - 1 };
        if (id === n && action === "drop") return { status: "lost" };
        if (id === n && action === "hold") return { status: "delayed" };
        return previous?.states[protocol][n - 1] ?? { status: "ready", slot: n - 1 };
      });
    }
    frames.push({
      title, description, action, id, states, before: previous?.states ?? states,
      bytes: count * 100, buffered, datagrams: udp.slice(),
      message, parts,
      beforeReadable: previous?.readable,
      readable: {
        TCP: parts.slice(0, count).join(""),
        UDP: udp.map(n => parts[n - 1]).join(""),
      },
    });
  }
  step("Send the same 400 bytes",
    "The app divides your text into four parts, each padded to 100 bytes. Blue blocks travel over an open TCP connection. Each green block is a separate UDP datagram.");
  if (delay) {
    step("Delay the first transmission",
      "Both copies of 1 take longer to cross the network. Neither has arrived. A delay alone does not mean the data was lost.", "hold", 1);
  }
  step("Deliver the first 100 bytes",
    "The receiving app can read bytes 1–100 over TCP. UDP delivers the first datagram as one message. This example numbers the datagrams so you can follow them.", "arrive", 1);
  if (loss) {
    step("Lose the second transmission",
      "The network drops both copies of 2. The TCP sender still needs confirmation for bytes 101–200. UDP has no built-in retry.", "drop", 2);
  } else {
    step("Deliver the second block",
      "The next 100 bytes extend the TCP stream to byte 200. The UDP receiver gets a second independent datagram.", "arrive", 2);
  }
  if (reorder) {
    step("Hold 3 in transit",
      "The network slows down 3 on both paths. The sender can still send 4, which may arrive first.", "hold", 3);
    step("Let 4 overtake 3",
      "TCP buffers bytes 301–400 because earlier bytes are missing. UDP delivers datagram 4 to the app immediately.", "arrive", 4);
    step("Receive 3 after 4", loss
      ? "TCP now holds 3 and 4 while it waits for 2. The UDP app sees 3 after 4. UDP does not restore send order."
      : "TCP can now release bytes 201–400 in order. The UDP app sees 4 before 3 because it receives datagrams as they arrive.", "arrive", 3);
  } else {
    step(loss ? "Wait for missing bytes" : "Extend the byte stream", loss
      ? "TCP holds bytes 201–300 in its receive buffer until the gap closes. The UDP app receives 3 without waiting for 2."
      : "Bytes 201–300 follow the previous bytes without a gap. UDP delivers datagram 3 independently.", "arrive", 3);
    step(loss ? "Keep later bytes buffered" : "Receive the final block", loss
      ? "TCP now holds 200 bytes behind the gap. The UDP app has already received datagrams 1, 3 and 4."
      : "The TCP stream now contains all 400 bytes. The UDP app has received four separate datagrams in send order this time.", "arrive", 4);
  }
  if (loss) {
    step("Retransmit the missing range",
      "The TCP sender’s timer expires. It resends bytes 101–200. Once they arrive, TCP releases them and the buffered bytes in order. UDP takes no action.", "retry", 2);
  }
  step("Compare what the apps received", loss
    ? "TCP delivered 400 bytes in order after one retry. The UDP app received only " + udp.join(", ") + ". It would need its own recovery policy."
    : reorder
      ? "TCP delivered the byte stream in order. The UDP app received all four datagrams in the order 1, 2, 4, 3."
      : "Both apps received all the data this time. TCP provides an ordered byte stream. UDP preserves each message boundary without guaranteeing arrival.");
  return frames;
}

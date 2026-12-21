export const SIGNAL_LAB = {
  id: "signals", title: "Bits & signals", description: "Send a byte as high and low levels and test even parity.",
};

const devices = [
  { id: "a", name: "PC A", kind: "pc", interfaces: [],
    description: "The sender converts text to bytes and adds a parity bit to the byte being sent. This lab shows the first byte only." },
  { id: "b", name: "PC B", kind: "pc", interfaces: [],
    description: "The receiver samples the signal once per bit interval and checks for an even count of ones, including the parity bit." },
];

// This is an illustrative binary link, separate from Ethernet framing.
// After encoding, disturb at most one bit, including the optional parity bit.
export function buildSignalTrace(message, flip = null) {
  const bytes = new TextEncoder().encode(message);
  const value = bytes[0] ?? 0;
  const bits = value.toString(2).padStart(8, "0").split("").map(Number);
  const count = word => word.reduce((sum, bit) => sum + bit, 0);
  const parity = count(bits) % 2;
  const sent = [...bits, parity];
  const received = sent.map((bit, i) => i === flip ? 1 - bit : bit);
  const valid = count(received) % 2 === 0;
  const frames = [];
  function add(from, to, index, title, description) {
    frames.push({ from, to, title, description, signal: { sent, received, flip, index, valid, value } });
  }
  add("a", "a", -2, "Encode one byte", bytes.length
    ? "We’ll send the first UTF-8 byte of your message. Its value is " + value + ". The eight columns read from left to right, most significant bit first."
    : "An empty message has no bytes. Use the practice byte 0 or type a message to transmit its first UTF-8 byte.");
  add("a", "a", -1, "Add even parity",
    "The byte has " + count(bits) + (count(bits) === 1 ? " one" : " ones") + ". PC A appends " + parity +
    " to make the total even. The ninth column carries this check bit.");
  sent.forEach((bit, index) => {
    const label = index === 8 ? "the parity bit" : "bit " + (index + 1);
    const sample = received[index] ? "high" : "low";
    add("a", "b", index, index === flip ? "A bit changes in transit" : "Sample " + label,
      index === flip
        ? "PC A sent " + bit + " for " + label + ". A disturbance makes PC B sample " + received[index] + " instead. The receiver will check the whole group."
        : "PC B samples a " + sample + " level and records " + bit + " for " + label + ". " +
          (index === 0 ? "This example uses high for 1 and low for 0." :
            received[index] === received[index - 1] ? "The level stays steady, but the clock marks a new bit interval." :
            "The level changed since the previous interval."));
  });
  add("b", "b", 9, valid ? "Parity passes" : "Parity detects an error", valid
    ? "The total is even. PC B removes the parity bit and reads byte " + value +
      ". Even parity can miss errors that flip an even number of bits."
    : "The total is odd. PC B detects an error and rejects the byte. Parity alone cannot tell the receiver which bit changed.");
  return { devices, frames };
}

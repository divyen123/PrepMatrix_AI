// OSI is a teaching model. In this example one application supplies the
// top three functions and sends one UDP datagram over IPv4 and Ethernet.
export const OSI_LAYERS = [
  {
    name: "Application", example: "Messaging app", color: "#ab9aff",
    send: ["Compose the message", "PC A’s messaging app prepares a short text for PC B. Both apps agree that one message fits in a single datagram."],
    receive: ["Read the message", "The receiving app displays the original text. The addresses, ports and frame check have already served their purpose."],
  },
  {
    name: "Presentation", example: "UTF-8", color: "#d494ef",
    send: ["Turn characters into bytes", "The app represents the text as UTF-8 bytes. Try a letter and then an emoji to see how the payload size changes."],
    receive: ["Decode the text", "PC B’s app interprets the bytes as UTF-8. Agreeing on the encoding lets both sides read the same characters."],
  },
  {
    name: "Session", example: "Conversation context", color: "#ff90a8",
    send: ["Use the conversation context", "The app associates the message with the current conversation. This example has one chat, so it needs no extra session header."],
    receive: ["Find the conversation", "The app associates the incoming data with the open conversation. UDP itself does not manage a session."],
  },
  {
    name: "Transport", example: "UDP", color: "#ffbf70",
    send: ["Choose the receiving app", "UDP adds an 8-byte header with the source and destination ports, length and checksum. The destination port is 9000."],
    receive: ["Deliver to port 9000", "UDP checks the datagram and passes its payload to the application socket listening on port 9000."],
  },
  {
    name: "Network", example: "IPv4", color: "#79baff",
    send: ["Address the IP packet", "IPv4 adds a 20-byte header with PC A’s source IP and PC B’s destination IP. Both computers are on the same subnet."],
    receive: ["Check the destination IP", "PC B recognizes its IPv4 address. The IP length excludes Ethernet padding, and the protocol field identifies UDP."],
  },
  {
    name: "Data link", example: "Ethernet II", color: "#57dece",
    send: ["Build an Ethernet frame", "Ethernet adds MAC addresses, a type field and an error check. Short packets get padding so the frame reaches 64 bytes."],
    receive: ["Verify the frame", "The network interface checks the frame check sequence (FCS) and destination MAC. The Ethernet type identifies the enclosed IPv4 packet."],
  },
  {
    name: "Physical", example: "Copper cable", color: "#85daa3",
    send: ["Transmit the bits", "The network interface turns bits into signals on the cable. The count here covers the Ethernet frame only, excluding synchronization and line coding."],
    receive: ["Recover the bits", "PC B’s interface samples the incoming signal, recovers the bits and passes them up for Ethernet frame processing."],
  },
];

export function buildOsiTrace(text) {
  const bytes = new TextEncoder().encode(text);
  const parts = [
    { label: "Ethernet", size: 14, layer: 2, detail: "Two 6-byte MAC addresses and a 2-byte type field identify the frame and its contents." },
    { label: "IPv4", size: 20, layer: 3, detail: "The example uses the standard IPv4 header without optional fields. Its length counts the packet, excluding the Ethernet wrapper." },
    { label: "UDP", size: 8, layer: 4, detail: "Source port 51234, destination port 9000, length and checksum each occupy two bytes." },
    { label: "Data", size: bytes.length, layer: 7, detail: "The message uses UTF-8. Each character takes between one and four bytes." },
    { label: "Padding", size: Math.max(0, 46 - 28 - bytes.length), layer: 2, detail: "Ethernet needs at least 46 bytes in its data field. Padding fills the space left by a short IP packet." },
    { label: "FCS", size: 4, layer: 2, detail: "The frame check sequence lets the receiver detect transmission errors in this frame." },
  ].filter(part => part.size || part.label === "Data");

  return Array.from({ length: 14 }, (_, i) => {
    const sending = i < 7;
    const number = sending ? 7 - i : i - 6;
    const layer = OSI_LAYERS[7 - number];
    const [title, description] = sending ? layer.send : layer.receive;
    const fields = parts.filter(part => part.layer >= number);
    const size = fields.reduce((n, field) => n + field.size, 0);
    const unit = ["", "Bits", "Frame", "Packet", "Datagram"][number] ?? "Data";
    const action = [
      "Compose", "UTF-8", "Chat selected", "Add UDP", "Add IPv4", "Wrap in Ethernet", "Send bits",
      "Recover bits", "Remove Ethernet", "Remove IPv4", "Remove UDP", "Find chat", "Read UTF-8", "Received",
    ][i];
    const delivered = i === 13;
    return { title, description, number, sending, layer, fields, size, unit, text, delivered, action };
  });
}

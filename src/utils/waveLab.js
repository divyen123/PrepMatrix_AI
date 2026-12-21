export const DEFAULT_WAVE = {
  mode: "analog", frequency: 3, amplitude: 1.2, attenuation: 35, noise: .25,
};
export const WAVE_PRESETS = [
  { title: "Clean link", attenuation: 0, noise: 0 },
  { title: "Weak link", attenuation: 85, noise: 1 },
];

// A repeatable, bounded disturbance. Changing one knob reuses the same
// samples, so a side-by-side comparison only reflects that change.
const disturbance = Array.from({ length: 81 }, (_, i) =>
  .55 * Math.sin(2.23 * i) - .29 * Math.cos(1.32 * i) + .16 * Math.sin(.67 * i));

export function voltageAt(settings, t) {
  const { mode, frequency, amplitude, attenuation, noise } = settings;
  const phase = t * frequency;
  const digital = Math.min(Math.floor(2 * phase), frequency * 2 - 1) % 2 === 0 ? 1 : -1;
  const sent = amplitude * (mode === "digital" ? digital : Math.sin(2 * Math.PI * phase));
  const attenuated = sent * (1 - attenuation / 100);
  const pos = t * (disturbance.length - 1);
  const i = Math.min(Math.floor(pos), disturbance.length - 2);
  const interference = noise * (disturbance[i] + (pos - i) * (disturbance[i + 1] - disturbance[i]));
  return { t, sent, attenuated, received: attenuated + interference };
}

export function buildWaveTrace(settings) {
  const { mode, amplitude, frequency, attenuation, noise } = settings;
  const digital = mode === "digital";
  const cycles = frequency === 1 ? "1 cycle" : frequency + " cycles";
  const peak = amplitude * (1 - attenuation / 100);
  const samples = Array.from({ length: 2 * frequency }, (_, i) => {
    const point = voltageAt(settings, (i + .5) / (frequency * 2));
    const sentBit = Number(point.sent >= 0);
    const receivedBit = Number(point.received >= 0);
    return { ...point, sentBit, receivedBit, error: sentBit !== receivedBit };
  });
  const errors = samples.filter(sample => sample.error).length;
  // Each half-cycle has an integer number of vertices. Insert both sides
  // of every digital transition at the same time to keep square edges.
  const points = [];
  const count = 480;
  for (let i = 0; i <= count; i++) {
    const point = voltageAt(settings, i / count);
    const last = points.at(-1);
    if (digital && last && last.sent !== point.sent) {
      points.push({ t: point.t, sent: last.sent, attenuated: last.attenuated, received: point.received - 2 * Math.sign(point.sent) * peak });
    }
    points.push(point);
  }
  const trace = { settings, digital, samples, points, errors, peak };
  return [
    {
      title: digital ? "Encode alternating bits" : "Generate a sine wave",
      description: digital
        ? "PC A sends alternating ones and zeros at " + samples.length + " bits per second. One high and one low interval make a full cycle."
        : "The sender produces " + cycles + " in one second. Increase frequency to fit more cycles in the same second, or raise amplitude to make each peak taller.",
    },
    {
      title: "Weaken the signal",
      showReference: noise > 0,
      description: (attenuation ? "A " + attenuation + "% drop reduces the amplitude from " +
        amplitude.toFixed(2) + " V to " + peak.toFixed(2) + " V." : "With no attenuation, the amplitude stays at " + peak.toFixed(2) + " V.") +
        (noise ? " The dashed line shows this signal before noise is added." : " Frequency stays the same."),
    },
    {
      title: "Add interference",
      showReference: noise > 0,
      description: noise
        ? "Noise shifts the received signal away from the dashed line by up to ±" + noise.toFixed(2) + " V. Raise the noise level and watch the gap widen."
        : "Noise is off. Raise the noise slider to add an irregular disturbance to the receiver’s signal.",
    },
    {
      title: digital ? "Decode each bit" : "Compare the traces",
      description: digital
        ? "PC B samples each interval at its midpoint. It reads 1 at or above 0 V and 0 below it. " +
          (errors ? "Red markers show the misread bits." : "Every bit matches. Try Weak link to test the receiver.")
        : "Compare both voltages at the same time. A clean link preserves the waveform. On a weak link, the disturbance can obscure even the peaks.",
    },
  ].map(step => ({ ...step, trace }));
}

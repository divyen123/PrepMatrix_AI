// Normalized, illustrative timing. Neither the shapes nor the sliders are
// patient measurements. Rate changes the clock, volume changes the excursion.
export const cycles = {
  heart: {
    title: "Heartbeat simulator", unit: "beat", rate: "Heart rate", volume: "Stroke volume",
    output: "Cardiac output", measure: "Blood pumped by one ventricle each minute",
    trace: "Ventricular volume above its minimum", source: "https://www.ncbi.nlm.nih.gov/books/NBK547686/",
    defaults: { rate: 70, volume: 70 },
    rateRange: [45, 150, 5], volumeRange: [40, 110, 5],
    speed: .25,
    phases: [
      { start: 0, label: "Fill", cue: "Inlet valves open", detail: "Blood enters both ventricles through the open tricuspid and mitral valves. The atria squeeze to finish filling.", pin: 0 },
      { start: .5, label: "Build pressure", cue: "All valves closed", detail: "The inlet valves close. Both ventricles begin contracting with all four valves closed, so pressure rises at constant volume.", pin: 2 },
      { start: .57, label: "Eject", cue: "Outlet valves open", detail: "The pulmonary and aortic valves open. The right ventricle pumps toward the lungs while the left pumps toward the body.", pin: 3 },
      { start: .9, label: "Relax", cue: "All valves closed", detail: "Both outlet valves close. Ventricular pressure drops while all four valves are closed, until filling begins again.", pin: 1 },
    ],
  },
  lungs: {
    title: "Breathing simulator", unit: "breath", rate: "Breathing rate", volume: "Tidal volume",
    output: "Minute ventilation", measure: "Air moved each minute, including air in the conducting airways",
    trace: "Air above the end-exhalation level", source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7648809/",
    defaults: { rate: 12, volume: 500 },
    rateRange: [8, 30, 1], volumeRange: [200, 900, 50],
    speed: 1,
    phases: [
      { start: 0, label: "Inhale", cue: "Diaphragm moves down", detail: "The diaphragm contracts and descends. As the lungs expand, pressure inside falls below the outside pressure and air flows in.", pin: 0 },
      { start: .4, label: "Exhale", cue: "Diaphragm rises", detail: "The diaphragm relaxes and rises. Elastic recoil pushes air out. Oxygen and carbon dioxide keep moving between air sacs and blood throughout the breath.", pin: 2 },
    ],
  },
};

export const perMinute = ({ rate, volume }) => rate * volume / 1000;
const ease = t => t * t * (3 - 2 * t);

export function cycleAt(id, position, volume) {
  const { phases } = cycles[id];
  const index = phases.findLastIndex(phase => position >= phase.start);
  const phase = phases[index];
  const end = phases[index + 1]?.start ?? 1;
  const t = (position - phase.start) / (end - phase.start);
  // Display only the change in volume. Both lungs and ventricles still
  // contain air or blood at the bottom of the curve.
  let fraction;
  if (id === "heart" && index === 0) {
    // Passive early filling and a smaller contribution from the atria.
    fraction = .8 * ease(Math.min(1, t / .65)) + .2 * ease(Math.max(0, (t - .65) / .35));
  } else if (id === "lungs") {
    fraction = index === 0 ? ease(t) : 1 - ease(t);
  } else {
    fraction = index === 1 ? 1 : index === 2 ? 1 - ease(t) : 0;
  }
  return { index, pin: phase.pin, position, t, fraction, change: fraction * volume, volume };
}

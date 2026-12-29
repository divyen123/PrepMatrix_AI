import { shuffler } from "./arcadeShuffle.js";

export const range = n => Array.from({ length: n }, (_, i) => i);
export const total = values => values.reduce((sum, value) => sum + value, 0);
export const choice = (label, sub, why, extra) => ({ label: String(label), sub, why, ...extra });
export const strip = (label, ...values) => ({ label, values });

// Each simulator records the state *before* a decision. Only a frame number
// goes in the move history, so undo and replay never rerun a partial algorithm.
export function simulation(info, seed, level) {
  const tier = { standard: 0, advanced: 1, expert: 2 }[level];
  const shuffle = shuffler(seed * 7919);
  const frames = [];
  const { policy, rule } = info.levels[tier];
  function ask(frame) {
    frames.push(structuredClone({ ...frame, answer: String(frame.answer) }));
  }
  // Compute plausible alternatives without duplicate or negative answers.
  function numbers(value, alternatives, why) {
    const pool = [...new Set([...alternatives, value + 1, value + 2, value + 3])]
      .filter(n => n >= 0 && n !== value);
    return shuffle([value, ...pool.slice(0, 3)]).map(n => choice(n, "", why));
  }
  const { inputs, summary, scene, strip } = info.build({ tier, seed, shuffle, ask, numbers, policy });
  const tasks = frames.map(frame => frame.task);
  frames.push({ prompt: "Challenge complete", detail: summary, strip, scene, options: [] });
  return {
    initial: 0, inputs, rule, policy,
    view(index) {
      return { ...frames[index], tasks, index, complete: index === tasks.length, summary };
    },
    move(index, key) {
      const frame = frames[index];
      if (index === tasks.length || key !== frame.answer) {
        const option = frame.options.find(o => o.label === key);
        return { error: option?.why || "Check the current rule and try again." };
      }
      return { state: index + 1, message: frame.message };
    },
  };
}

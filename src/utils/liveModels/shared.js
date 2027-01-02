/*
 * A live model is a small working copy of a data structure or algorithm.
 *
 *   start(random, options)        a first state
 *   draw(state)                   where everything stands: { columns, rows, slots, tiles, links, tags, output }
 *   actions(state)                what the student can do now
 *   run(state, action, random)    the frames of one action: [{ state, looks, note, steps }]
 *   ask(random, options)          a question the student answers by tapping the model
 *   describe(state)               the same picture in words
 *
 * Places are counted in cells from the top left, and name the middle of a tile.
 */

// Each value keeps its colour wherever it moves. Neighbouring hues are far enough apart to tell at a glance.
export const HUES = [250, 338, 66, 154, 294, 22, 198];

export const pick = (random, list) => list[Math.floor(random() * list.length)];

export const between = (random, low, high) => low + Math.floor(random() * (high - low + 1));

export const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

export function shuffle(random, list) {
  const mixed = [...list];
  for (let index = mixed.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [mixed[index], mixed[other]] = [mixed[other], mixed[index]];
  }
  return mixed;
}

/** Two-digit numbers that are all different. */
export function numbers(random, count, { low = 10, high = 99, apart = 1, not = [] } = {}) {
  const chosen = [];
  for (let tries = 0; chosen.length < count && tries < 2000; tries += 1) {
    const value = between(random, low, high);
    if ([...chosen, ...not].every((other) => Math.abs(other - value) >= apart)) chosen.push(value);
  }
  return chosen;
}

/** The next tile to be added. It is made early so its button can already show its number and colour. */
export function nextTile(state, value) {
  const made = (state.made || 0) + 1;
  return { ...state, made, next: { id: `t${made}`, value, hue: HUES[made % HUES.length] } };
}

/** Tiles for a model's first values. */
export const firstTiles = (values) => values.map((value, index) => ({ id: `t${index + 1}`, value, hue: HUES[(index + 1) % HUES.length] }));

export const listed = (values) => (values.length < 2
  ? values.join("")
  : `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`);

import { firstTiles, nextTile, numbers, pick, plural } from "./shared.js";

const BUCKETS = 7;
const LONGEST = 4;
const bucketOf = (value) => value % BUCKETS;
const keysOf = (state) => state.buckets.flat();

function ready(state, random) {
  const taken = keysOf(state).map((key) => key.value);
  const fits = Array.from({ length: 60 }, () => numbers(random, 1, { not: taken })[0]).find((value) => state.buckets[bucketOf(value)].length < LONGEST);
  return nextTile(state, fits ?? numbers(random, 1, { not: taken })[0]);
}

function create(random) {
  const values = numbers(random, 3);
  // One more key shares a bucket, so a chain is there to see from the start.
  const pair = numbers(random, 40, { not: values }).find((value) => bucketOf(value) === bucketOf(values[0])) ?? values[0] + BUCKETS;
  const buckets = Array.from({ length: BUCKETS }, () => []);
  const keys = firstTiles([...values, pair]);
  keys.forEach((key) => buckets[bucketOf(key.value)].push(key));
  return ready({ buckets, chosen: keys[3].id, made: 4 }, random);
}

const division = (value) => `${value} mod ${BUCKETS} is ${bucketOf(value)}`;

function insert(state, random) {
  const { next, buckets } = state;
  const bucket = bucketOf(next.value);
  const chain = buckets[bucket];
  if (chain.length >= LONGEST) return [{ state, stop: true, steps: 0, note: `Bucket ${bucket} already has a chain of ${LONGEST}. A real table would grow now and spread its keys out.` }];
  return [
    { state, looks: { [`b${bucket}`]: "active" }, steps: 1, note: `${division(next.value)}, so ${next.value} belongs in bucket ${bucket}.` },
    {
      state: ready({ ...state, buckets: buckets.with(bucket, [...chain, next]), chosen: next.id }, random),
      looks: { [`b${bucket}`]: "active", [next.id]: "active" },
      steps: 1 + chain.length,
      note: chain.length
        ? `${chain.length === 1 ? `${chain[0].value} is` : `${chain.length} keys are`} already there. That is a collision, so ${next.value} joins the end of the chain.`
        : `Bucket ${bucket} was empty, so ${next.value} goes straight in.`,
    },
  ];
}

function find(state) {
  const key = keysOf(state).find((item) => item.id === state.chosen);
  const bucket = bucketOf(key.value);
  const chain = state.buckets[bucket];
  const frames = [{ state, looks: { [`b${bucket}`]: "active" }, steps: 0, note: `${division(key.value)}, so only bucket ${bucket} can hold ${key.value}.` }];
  const seen = {};
  for (const item of chain) {
    const found = item.id === key.id;
    const steps = frames.length;
    frames.push({
      state, looks: { [`b${bucket}`]: "active", ...seen, [item.id]: found ? "good" : "active" }, steps,
      note: found ? `Found ${key.value} after ${plural(steps, "look")}, out of ${plural(keysOf(state).length, "key")}.` : `${item.value} is not ${key.value}, so follow the chain.`,
    });
    if (found) break;
    seen[item.id] = "seen";
  }
  return frames;
}

export const hashTable = {
  id: "hash-table",
  name: "Hash table",
  layout: "side",
  hint: `Add a key and watch which bucket it goes to. The bucket is key mod ${BUCKETS}.`,
  enter: [1.6, 0],
  exit: [1.6, 0],
  start: create,

  draw({ buckets, chosen }) {
    return {
      columns: LONGEST + 1.5,
      rows: BUCKETS,
      cell: 66,
      row: 42,
      slots: buckets.map((_, bucket) => ({ id: `b${bucket}`, look: "bucket", x: 0.5, y: bucket + 0.5, size: 0.72, low: true, text: bucket, name: `Bucket ${bucket}` })),
      tiles: buckets.flatMap((chain, bucket) => chain.map((key, place) => ({ ...key, x: place + 1.75, y: bucket + 0.5, size: 0.72, low: true, chosen: key.id === chosen }))),
      links: buckets.flatMap((chain, bucket) => chain.map((key, place) => ({ id: `${key.id}-in`, from: place ? chain[place - 1].id : `b${bucket}`, to: key.id }))),
    };
  },

  describe: ({ buckets }) => `A hash table with ${BUCKETS} buckets. ${buckets.map((chain, bucket) => (chain.length ? `Bucket ${bucket}: ${chain.map((key) => key.value).join(", ")}` : "")).filter(Boolean).join(". ")}.`,

  actions(state) {
    const chosen = keysOf(state).find((key) => key.id === state.chosen);
    return [
      { id: "insert", label: "Add", tile: state.next, main: true },
      { id: "find", label: "Find", tile: chosen, disabled: !chosen },
      { id: "new", label: "Start over" },
    ];
  },

  run(state, action, random) {
    if (action.id === "insert") return insert(state, random);
    if (action.id === "find") return find(state);
    if (action.id === "new") return [{ state: create(random), steps: 0, note: `A key's bucket is what is left after dividing it by ${BUCKETS}, written key mod ${BUCKETS}.` }];
    const key = keysOf(state).find((item) => item.id === action.tile);
    return [{ state: { ...state, chosen: key.id }, looks: { [`b${bucketOf(key.value)}`]: "active" }, steps: 0, note: `${key.value} is in bucket ${bucketOf(key.value)}, because ${division(key.value)}.` }];
  },

  tap: (state, id) => (keysOf(state).some((key) => key.id === id) ? { id: "choose", tile: id } : null),

  ask(random) {
    const state = create(random);
    const { next, buckets } = state;
    const bucket = bucketOf(next.value);
    const chain = buckets.find((keys) => keys.length > 1);
    return pick(random, [
      ...Array(2).fill({
        state, ask: `The bucket is key mod ${BUCKETS}, the remainder after dividing by ${BUCKETS}. Tap the bucket for ${next.value}.`, answers: [`b${bucket}`], then: [{ id: "insert" }],
        why: `${next.value} is ${Math.floor(next.value / BUCKETS)} × ${BUCKETS} + ${bucket}, so ${division(next.value)}.`,
      }),
      {
        state: { ...state, chosen: chain[1].id }, ask: `The table is searched for ${chain[1].value}. Tap the key that is checked first.`, answers: [chain[0].id], then: [{ id: "find" }],
        why: `Both keys are in bucket ${bucketOf(chain[1].value)}, and the chain is checked from its start.`,
      },
    ]);
  },
};

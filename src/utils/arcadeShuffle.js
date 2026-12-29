// Generate a board once from its seed. A retry can reproduce that board
// without storing a generator in the player's move history.
export function shuffler(seed) {
  let n = seed >>> 0;
  return values => {
    const result = [...values];
    for (let i = result.length - 1; i > 0; --i) {
      n = (Math.imul(1664525, n) + 1013904223) >>> 0;
      const j = Math.floor((i + 1) * n / 4294967296);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };
}

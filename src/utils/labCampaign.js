// A cleared stage stays open across new daily boards. The first stage reuses
// the original mode key so older profiles keep their XP and stars.
export const levels = [
  { title: "Rookie", hearts: 5, combo: 4, spare: 4, bonus: 0 },
  { title: "Apprentice", hearts: 5, combo: 5, spare: 3, bonus: 5 },
  { title: "Specialist", hearts: 4, combo: 6, spare: 2, bonus: 10 },
  { title: "Expert", hearts: 4, combo: 7, spare: 1, bonus: 15 },
  { title: "Elite", hearts: 3, combo: 8, spare: 0, bonus: 20 },
  { title: "Boss", hearts: 2, combo: 10, spare: 0, bonus: 35 },
];

export const isCampaign = mode => mode === "play" || mode === "challenge";

export function missionKey(id, mode, variant = 0, scenario = "") {
  const key = id + "." + mode;
  if (scenario) return key + "." + scenario;
  return variant ? key + "." + (variant + 1) : key;
}

export function campaignStatus(records, id, mode) {
  const ratings = levels.map((_, i) => records[missionKey(id, mode, i)] || 0);
  const next = ratings.indexOf(0);
  return {
    ratings, next, completed: ratings.filter(Boolean).length,
    unlocked: mode !== "challenge" || next < 0 ? levels.length : next + 1,
  };
}

export function moveLimit(m) {
  // Search and scheduling only accept correct decisions. Networks use cost.
  if (m.id === "networks") return m.limit;
  return m.budget + (m.jobs || m.id === "search" ? 0 : levels[m.variant].spare);
}

export function challengeTurn(game, level, valid) {
  const hearts = game.hearts ?? level.hearts;
  if (!valid) return { hearts: Math.max(0, hearts - 1), combo: 0 };
  const combo = (game.combo || 0) + 1;
  return combo === level.combo ? { hearts: Math.min(level.hearts, hearts + 1), combo: 0 } : { hearts, combo };
}

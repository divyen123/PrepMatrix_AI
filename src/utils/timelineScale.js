const yearOf = ({ marker }) => (/^\d{3,4}$/u.test(marker.trim()) ? Number(marker) : null);

/** The years of a timeline, or null when its markers are not all plain years in order. */
function yearsOf(items) {
  const years = items.map(yearOf);
  return years.every((year, index) => year !== null && (index === 0 || year >= years[index - 1])) ? years : null;
}

/**
 * Where each event stands on the line, from 0 to 1. Years are placed to scale, so a crowded decade looks crowded,
 * with just enough room between events to tap each one.
 */
export function placeEvents(items) {
  const last = items.length - 1;
  const years = yearsOf(items);
  if (!years || years[last] === years[0]) return items.map((_, index) => index / last);
  const gap = Math.min(0.1, 0.8 / last);
  const places = years.map((year) => (year - years[0]) / (years[last] - years[0]));
  for (let index = 1; index <= last; index += 1) places[index] = Math.max(places[index], places[index - 1] + gap);
  places[last] = 1;
  for (let index = last - 1; index > 0; index -= 1) places[index] = Math.min(places[index], places[index + 1] - gap);
  return places;
}

/** How long after the event before it this one came, in words, when both have a year. */
export function timeSince(items, index) {
  const years = yearsOf(items);
  if (!index || !years) return "";
  const passed = years[index] - years[index - 1];
  if (!passed) return "In the same year";
  return `${passed} ${passed === 1 ? "year" : "years"} later`;
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { placeEvents, timeSince } from "./timelineScale.js";

const events = (...markers) => markers.map((marker) => ({ marker, label: marker }));

test("years are placed to scale, with room to tap each one", () => {
  const places = placeEvents(events("1900", "1950", "1998", "1999", "2000"));
  assert.equal(places[0], 0);
  assert.equal(places[1], 0.5);
  assert.equal(places[4], 1);
  places.slice(1).forEach((place, index) => assert.ok(place - places[index] >= 0.0999, `${places}`));
});

test("a crowded line still fits, from first to last", () => {
  const places = placeEvents(events("1000", "1001", "1002", "1003", "1004", "1005", "1006", "1007", "1008", "2000"));
  assert.equal(places[0], 0);
  assert.equal(places.at(-1), 1);
  places.slice(1).forEach((place, index) => assert.ok(place - places[index] >= 0.0888, `${places}`));
});

test("markers that are not plain years in order are spaced evenly", () => {
  for (const markers of [["Early", "Middle", "Late"], ["1900", "c. 1950", "2000"], ["1950", "1900", "2000"], ["1900", "1900", "1900"]]) {
    assert.deepEqual(placeEvents(events(...markers)), [0, 0.5, 1]);
  }
});

test("says how long passed only when both dates are years", () => {
  const items = events("1857", "1885", "1886", "1886");
  assert.deepEqual(items.map((_, index) => timeSince(items, index)), ["", "28 years later", "1 year later", "In the same year"]);
  assert.equal(timeSince(events("Early", "1900", "1901"), 2), "");
});

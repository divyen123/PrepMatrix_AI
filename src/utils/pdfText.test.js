import assert from "node:assert/strict";
import test from "node:test";
import { pdfSafeText } from "./pdfText.js";

test("writes out the symbols the built-in PDF fonts cannot draw", () => {
  assert.equal(pdfSafeText("ready \u2192 running, \u03c0r\u00b2 \u2264 10, \u20b9500"), "ready -> running, pi r\u00b2 <= 10, Rs 500");
  assert.equal(pdfSafeText("O(log\u2082 n), 5 \u2126, caf\u00e9, \u010capek"), "O(log2 n), 5 Omega, caf\u00e9, Capek");
  assert.equal(pdfSafeText("sin\u03b8, \u0394t = 5 \u03bcs"), "sin theta, Delta t = 5 \u00b5s");
  assert.equal(pdfSafeText("\u2022 Point \u2013 \u201cquoted\u201d\u2026\r\n1\u202fmillion"), "\u2022 Point - \"quoted\"...\n1 million");
  assert.equal(pdfSafeText("\u0939 \ud83d\ude00"), "? ?");
  assert.equal(pdfSafeText(null), "");
});

test("keeps powers readable as powers", () => {
  assert.equal(pdfSafeText("x\u00b2 + y\u00b3"), "x\u00b2 + y\u00b3");
  assert.equal(pdfSafeText("2\u207f, 10\u207b\u00b3, x\u2074\u00b2"), "2^n, 10^-3, x^42");
});

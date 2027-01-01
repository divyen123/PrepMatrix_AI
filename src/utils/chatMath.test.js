import assert from "node:assert/strict";
import test from "node:test";
import { mathInWords, matchChatMath, readMathBlock, speakChatMath, splitChatMath } from "./chatMath.js";
import { tokenizeChatMessageInline } from "./chatMessageLinks.js";

const mathIn = (text) => tokenizeChatMessageInline(text).filter((token) => token.type === "math").map((token) => token.value);

test("finds maths in every common style", () => {
  assert.deepEqual(mathIn("Energy is $E = mc^2$ and \\(a^2 + b^2\\)."), ["E = mc^2", "a^2 + b^2"]);
  assert.deepEqual(mathIn("So \\[x = 1\\] and $$y = 2$$"), ["x = 1", "y = 2"]);
  assert.deepEqual(mathIn("For $n$ items and $f(x)$"), ["n", "f(x)"]);
  assert.equal(matchChatMath("$$y$$", 0).token.display, true);
  assert.equal(matchChatMath("$y$", 0).token.display, false);
});

test("leaves money, shell names and unfinished marks as ordinary text", () => {
  for (const text of [
    "It costs $5 and $10.", "Between $5-$10 today", "You have $5 and 10$ left", "Use $HOME or $PATH here", "Only $ one",
    "$ x = 1 $", "An open $x = 1", "\\(never closed",
  ]) {
    assert.deepEqual(mathIn(text), [], text);
    assert.equal(tokenizeChatMessageInline(text).map((token) => token.value).join(""), text);
  }
  assert.equal(tokenizeChatMessageInline("Pay \\$5 now").map((token) => token.value).join(""), "Pay $5 now");
});

test("maths inside code stays code, and other formatting still works", () => {
  assert.deepEqual(tokenizeChatMessageInline("Use `$x^2$` then **bold** and $x_1 * x_2$").map((token) => token.type), [
    "text", "code", "text", "strong", "text", "math",
  ]);
});

test("reads maths set on its own lines", () => {
  assert.deepEqual(readMathBlock(["$$", "x = \\frac{1}{2}", "$$", "next"], 0), { value: "x = \\frac{1}{2}", next: 3 });
  assert.deepEqual(readMathBlock(["\\[ x = 1 \\]"], 0), { value: "x = 1", next: 1 });
  assert.deepEqual(readMathBlock(["$$x = 1$$."], 0), { value: "x = 1", next: 1 });
  assert.deepEqual(readMathBlock(["text", "\\[", "a", "+ b", "\\]"], 1), { value: "a\n+ b", next: 5 });
  assert.equal(readMathBlock(["$$", "never closed"], 0), null);
  assert.equal(readMathBlock(["$$x$$ and then $$y$$"], 0), null);
  assert.equal(readMathBlock(["plain"], 0), null);
  assert.equal(readMathBlock(["$$$$"], 0), null);
});

test("cuts an answer into text and maths without touching code", () => {
  assert.deepEqual(splitChatMath("So $v = u + at$ here.\n$$\nF = ma\n$$\nIt costs $5."), [
    "So ", { value: "v = u + at", display: false, source: "$v = u + at$" }, " here.\n",
    { value: "F = ma", display: true, block: true, source: "$$\nF = ma\n$$" }, "\nIt costs $5.",
  ]);
  for (const text of ["Run `echo $a$` now", "```sh\n$$\nx\n$$\n```", "", "One\n\nTwo\n"]) {
    assert.deepEqual(splitChatMath(text), text ? [text] : []);
  }
  const mixed = "A \\(x^2\\) and $$y$$\n\\[\nz = 1\n\\]\nend";
  assert.equal(splitChatMath(mixed).map((part) => part.source ?? part).join(""), mixed, "nothing is lost");
});

test("says maths in words for spoken answers", () => {
  assert.equal(mathInWords("E = mc^2"), "E equals mc squared");
  assert.equal(mathInWords("\\frac{a}{b}"), "a over b");
  assert.equal(mathInWords("x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}"), "x equals minus b plus or minus the square root of b squared minus 4ac over 2a");
  assert.equal(mathInWords("a \\leq b"), "a is at most b");
  assert.equal(mathInWords("\\theta \\times 2"), "theta times 2");
  assert.equal(speakChatMath("So $v = u + at$ here.\n$$\nF = ma\n$$\nIt costs $5."), "So v equals u plus at here.\nF equals ma.\nIt costs $5.");
});

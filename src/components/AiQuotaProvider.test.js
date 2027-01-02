import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { AI_FEATURES, getAiCreditPolicy, getAiRequestErrorMessage } from "../utils/aiQuota.js";

const stylesheet = readFileSync(new URL("../App.css", import.meta.url), "utf8");
const providerSource = readFileSync(new URL("./AiQuotaProvider.jsx", import.meta.url), "utf8");

function ruleFor(selector) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return stylesheet.match(new RegExp(`${escapedSelector} \\{([\\s\\S]*?)\\n\\}`, "u"))?.[1] || "";
}

test("monthly allowance popup uses an opaque active-theme surface", () => {
  const baseRule = ruleFor(".ai-credit-popover");
  const darkRule = ruleFor("body.dark .ai-credit-popover");

  assert.match(baseRule, /border: 1px solid var\(--border\)/u);
  assert.match(baseRule, /background: var\(--bg-secondary, var\(--bg\)\)/u);
  assert.match(baseRule, /color: var\(--text\)/u);
  assert.match(baseRule, /backdrop-filter: none/u);
  assert.match(baseRule, /-webkit-backdrop-filter: none/u);
  assert.doesNotMatch(darkRule, /background\s*:/u);
  assert.doesNotMatch(stylesheet, /body\.dark \.ai-credit-popover\s*\{[^}]*#111b2d/u);
});

test("monthly allowance popup stays opaque for image themes with and without glass", () => {
  const glassRule = ruleFor("body.has-bg-image:not(.no-glass-cards) .ai-credit-popover");
  const solidRule = ruleFor("body.has-bg-image.no-glass-cards .ai-credit-popover");

  assert.match(glassRule, /background: rgb\(var\(--bg-surface-rgb, 18, 27, 45\)\) !important/u);
  assert.match(glassRule, /border-color: rgba\(255, 255, 255, 0\.13\)/u);
  assert.match(glassRule, /backdrop-filter: none !important/u);
  assert.match(glassRule, /-webkit-backdrop-filter: none !important/u);
  assert.doesNotMatch(glassRule, /background: rgba\(/u);

  assert.match(solidRule, /background: rgb\(var\(--bg-surface-rgb, 18, 27, 45\)\) !important/u);
  assert.match(solidRule, /backdrop-filter: none !important/u);
  assert.match(solidRule, /-webkit-backdrop-filter: none !important/u);
});

test("monthly allowance close action inherits popup theme tokens", () => {
  const closeRule = ruleFor("body .ai-credit-popover-head button");

  assert.match(closeRule, /border-color: var\(--border\) !important/u);
  assert.match(closeRule, /background: var\(--surface-muted\) !important/u);
  assert.match(closeRule, /color: var\(--text-muted\) !important/u);
});

test("refreshes the authoritative account balance after navigation and when details open", () => {
  assert.match(providerSource, /const location = useLocation\(\)/u);
  assert.match(providerSource, /\[location\.key, refresh\]/u);
  assert.match(providerSource, /if \(!open\) refresh\(\)/u);
});

test("a personal key bypasses exhausted app credits for every AI feature", () => {
  const app = getAiCreditPolicy({ remaining: 0 });
  const own = getAiCreditPolicy({ source: "personal", remaining: 0 });
  for (const feature of Object.values(AI_FEATURES)) {
    assert.equal(app.hasInsufficientCredits(feature), true, feature);
    assert.equal(own.hasInsufficientCredits(feature), false, feature);
    assert.equal(own.getCost(feature), 0, feature);
  }
  const restored = getAiCreditPolicy({ source: "app", remaining: 3, costs: { quiz: 4 } });
  assert.equal(restored.hasInsufficientCredits("quizGeneration"), true);
  assert.equal(restored.hasInsufficientCredits("studyChat"), false);
});

test("offers only what the server lists, and assumes everything until it has", () => {
  const older = getAiCreditPolicy({ remaining: 5, features: ["chat", "quiz"] });
  assert.equal(older.isSupported(AI_FEATURES.NOTEBOOK_VISUALS), false);
  assert.equal(older.isSupported("studyChat"), true);
  for (const quota of [null, {}, { features: [] }]) {
    assert.equal(getAiCreditPolicy(quota).isSupported(AI_FEATURES.NOTEBOOK_VISUALS), true);
  }
  assert.match(providerSource, /features: sourceCosts \? Object\.keys\(sourceCosts\)\.map\(canonicalAiFeature\) : previous\?\.features/u);
});

test("an error page from the server is explained instead of shown as a failed request", () => {
  const page = (status, details = {}) => Object.assign(new Error("Request failed."), { status, details });
  assert.match(getAiRequestErrorMessage(page(404)), /still updating.*Nothing was charged/u);
  assert.match(getAiRequestErrorMessage(page(502)), /stopped answering/u);
  const answered = Object.assign(new Error("This notebook topic could not be found."), {
    status: 404, code: "LEARNING_NOTEBOOK_NOT_FOUND", details: { error: "This notebook topic could not be found." },
  });
  assert.equal(getAiRequestErrorMessage(answered), "This notebook topic could not be found.");
});

test("personal provider errors do not promise a PrepMatrix credit refund", () => {
  const error = Object.assign(new Error("Provider error"), {
    aiSource: "personal", code: "AI_PROVIDER_UNAVAILABLE", details: { creditsRefunded: true },
  });
  assert.doesNotMatch(getAiRequestErrorMessage(error), /refund|shared/iu);
  error.aiSource = "app";
  assert.match(getAiRequestErrorMessage(error), /refunded/u);
});

test("the top bar and CodeMatrix show the active key even with zero or unknown app credits", async t => {
  const vite = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true } });
  t.after(() => vite.close());
  const { AiQuotaContext } = await vite.ssrLoadModule("/src/utils/aiQuota.js");
  const { AiCreditIndicator, AiCreditCost } = await vite.ssrLoadModule("/src/components/AiQuotaProvider.jsx");
  const { default: Assistant } = await vite.ssrLoadModule("/src/components/CodeMatrixAssistant.jsx");
  const render = quota => renderToStaticMarkup(
    React.createElement(AiQuotaContext.Provider, { value: { quota, ...getAiCreditPolicy(quota) } },
      React.createElement(AiCreditIndicator),
      React.createElement(AiCreditCost, { feature: AI_FEATURES.CHAT }),
      React.createElement(Assistant, { availability: "available", session: { peek: () => null } }),
    ),
  );
  const app = render({ source: "app", remaining: 0 });
  assert.match(app, /ai-credit-trigger is-low is-empty/u);
  assert.match(app, /cmx-assistant-primary"[^>]* disabled=/u);
  for (const remaining of [0, null]) {
    const own = render({ source: "personal", remaining });
    assert.match(own, /My API key is active/u);
    assert.match(own, /Review this error/u);
    assert.doesNotMatch(own, /is-empty|is-low| disabled=|credits|credit balance/iu);
  }
});

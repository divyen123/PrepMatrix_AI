import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { parseFragment } from "parse5";
import { createServer } from "vite";

const initial = {
  source: "app", provider: "", model: "", key: null,
  keyStorageAvailable: true, personalAllowed: true, geminiPersonalAllowed: true,
  models: [
    { id: "shared", provider: "groq", roles: ["Chat default", "Exam fallback"], available: true },
    { id: "shared", provider: "gemini", roles: ["Learning default"], available: true },
    { id: "spare", provider: "gemini", roles: ["Learning fallback"], available: false },
  ],
};

function option(html, label) {
  const elements = node => [node, ...(node.childNodes || []).flatMap(elements)];
  const options = elements(parseFragment(html))
    .filter(node => node.attrs)
    .map(node => Object.fromEntries(node.attrs.map(attr => [attr.name, attr.value])))
    .filter(attrs => attrs.role === "option" && attrs["aria-label"] === label);
  assert.equal(options.length, 1, "Expected one option for " + label);
  return options[0];
}

test("Data & Security distinguishes app model preferences from a verified personal key", async t => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });
  t.after(() => vite.close());
  const { AiModelForm } = await vite.ssrLoadModule("/src/components/SettingsAiModels.jsx");
  const render = (overrides = {}, intent) => renderToStaticMarkup(
    React.createElement(MemoryRouter, {}, React.createElement(AiModelForm, { initial: { ...initial, ...overrides }, intent })),
  );
  const automatic = render();
  assert.match(automatic, /checked="" value="app"\s*\/><span>PrepMatrix AI/u);
  assert.equal(option(automatic, "Automatic (recommended)")["aria-selected"], "true");
  const fallback = option(automatic, "Google Gemini · spare · Fallback · Unavailable");
  assert.equal(fallback["aria-disabled"], "true");
  assert.match(fallback["aria-description"], /Google restricts Gemini.*under 18/u);
  assert.match(automatic, /class="settings-ai-model-row" tabindex="0" aria-description="Google restricts Gemini/u);
  assert.equal(option(automatic, "Google Gemini · shared · Default")["aria-disabled"], "false");
  assert.match(automatic, /Model roles and availability \(3\)/u);
  assert.match(automatic, /Groq · shared[\s\S]*Chat default · Exam fallback/u);
  assert.match(automatic, /Google Gemini · spare[\s\S]*Learning fallback · Unavailable/u);
  assert.doesNotMatch(automatic, /type="password"/u);
  const preference = render({ provider: "groq", model: "shared" });
  assert.equal(option(preference, "Groq · shared · Default · Fallback")["aria-selected"], "true");
  assert.equal(option(preference, "Google Gemini · shared · Default")["aria-selected"], "false");
  const retired = render({ provider: "groq", model: "retired" });
  assert.equal(option(retired, "groq/retired · Unavailable")["aria-disabled"], "true");
  assert.equal(option(retired, "groq/retired · Unavailable")["aria-selected"], "true");

  const connect = render({ geminiPersonalAllowed: false }, "personal");
  assert.match(connect, /role="combobox"[^>]*disabled=""><span>Verify your key first/u);
  assert.equal(option(connect, "Google Gemini")["aria-disabled"], "true");
  assert.equal(option(connect, "Google Gemini")["aria-description"], fallback["aria-description"]);
  assert.equal(option(connect, "Groq")["aria-disabled"], "false");
  assert.match(connect, /type="password" value=""/u);
  assert.match(connect, /<button type="button" disabled="">Verify/u);
  assert.match(connect, /provider receives your prompts and files/u);
  assert.match(connect, /encrypt saved keys/u);
  assert.doesNotMatch(connect, /Save changes|Model roles and availability/u);
  const gemini = render({}, "personal");
  assert.equal(option(gemini, "Google Gemini")["aria-disabled"], "false");
  assert.equal(option(gemini, "Google Gemini")["aria-description"], undefined);
  const ageRequired = render({ personalAllowed: false, needsProfileAge: true });
  assert.match(ageRequired, /href="\/settings\?section=profile"/u);
  assert.doesNotMatch(ageRequired, /type="password"/u);
  for (const restriction of [{ personalAllowed: false }, { keyStorageAvailable: false }]) {
    const blocked = render(restriction, "personal");
    assert.match(blocked, /disabled=""[^>]*value="personal"/u);
    assert.doesNotMatch(blocked, /type="password"/u);
  }

  const account = {
    source: "personal", provider: "groq", model: "my-model",
    key: { provider: "groq", last4: "1234", models: [{ id: "my-model", provider: "groq" }] },
  };
  const saved = render(account);
  assert.match(saved, /••••1234/u);
  assert.equal(option(saved, "Groq · my-model")["aria-selected"], "true");
  assert.match(saved, /Replace key[\s\S]*Remove/u);
  assert.doesNotMatch(saved, /type="password"|Learning fallback/u);
  const restricted = render({ ...account, personalAllowed: false });
  assert.match(restricted, /Remove/u);
  assert.doesNotMatch(restricted, /Replace key/u);
  const manage = render({ ...account, source: "app", model: "", provider: "" }, "manage");
  assert.match(manage, /Replace key[\s\S]*Remove/u);
  const switchBack = render(account, "app");
  assert.match(switchBack, /PrepMatrix chooses a model/u);
  assert.doesNotMatch(switchBack, /<button[^>]*disabled=""[^>]*>[\s\S]*Save changes/u);
});

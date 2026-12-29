import assert from "node:assert/strict";
import test from "node:test";
import {
  APP_NAVIGATION_SHORTCUTS,
  APP_SHORTCUT_GUIDE_GROUPS,
  resolveAppKeyboardShortcut,
} from "./appKeyboardShortcuts.js";

function keyboardEvent(overrides = {}) {
  return {
    altKey: false,
    ctrlKey: false,
    defaultPrevented: false,
    key: "",
    metaKey: false,
    repeat: false,
    shiftKey: false,
    target: null,
    ...overrides,
  };
}

test("resolves global workspace shortcuts", () => {
  assert.deepEqual(
    resolveAppKeyboardShortcut(keyboardEvent({ ctrlKey: true, shiftKey: true, key: "M" })),
    { action: "open-voice-assistant" },
  );
  assert.deepEqual(
    resolveAppKeyboardShortcut(keyboardEvent({ ctrlKey: true, key: "k" })),
    { action: "focus-ask" },
  );
  assert.deepEqual(
    resolveAppKeyboardShortcut(keyboardEvent({ ctrlKey: true, key: "," })),
    { action: "open-settings" },
  );
  assert.deepEqual(
    resolveAppKeyboardShortcut(keyboardEvent({ ctrlKey: true, shiftKey: true, key: "L" })),
    { action: "lock-app" },
  );
});

test("maps numbered navigation shortcuts to the current sidebar pages", () => {
  assert.deepEqual(
    APP_NAVIGATION_SHORTCUTS.map(({ key, label, route }) => ({ key, label, route })),
    [
      { key: "1", label: "Dashboard", route: "/dashboard" },
      { key: "2", label: "Subjects", route: "/subjects" },
      { key: "3", label: "Start Learning", route: "/learn" },
      { key: "4", label: "Planner", route: "/planner" },
      { key: "5", label: "Analytics", route: "/analytics" },
      { key: "6", label: "Notes", route: "/notes" },
      { key: "7", label: "Quiz", route: "/quiz" },
      { key: "8", label: "Materials", route: "/resources" },
      { key: "9", label: "Resume Builder", route: "/resume-builder" },
    ],
  );
  APP_NAVIGATION_SHORTCUTS.forEach((shortcut) => {
    assert.deepEqual(
      resolveAppKeyboardShortcut(keyboardEvent({ altKey: true, key: shortcut.key })),
      shortcut,
    );
  });
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ altKey: true, key: "0" })), null);
  assert.ok(APP_SHORTCUT_GUIDE_GROUPS.find((group) => group.id === "navigation")
    .items.every((item) => item.label !== "Open Report"));
});

test("guide presents workspace, navigation, and page-specific actions", () => {
  assert.deepEqual(
    APP_SHORTCUT_GUIDE_GROUPS.map((group) => group.id),
    ["workspace", "navigation", "page-actions"],
  );
  assert.ok(APP_SHORTCUT_GUIDE_GROUPS.flatMap((group) => group.items).length >= 25);
  assert.deepEqual(
    APP_SHORTCUT_GUIDE_GROUPS
      .find((group) => group.id === "workspace")
      ?.items.find((item) => item.label === "Open the voice assistant microphone")
      ?.keys,
    ["Ctrl", "Shift", "M"],
  );
  assert.deepEqual(
    APP_SHORTCUT_GUIDE_GROUPS
      .find((group) => group.id === "workspace")
      ?.items.find((item) => item.label === "Lock app")
      ?.keys,
    ["Ctrl", "Shift", "L"],
  );
  const codeMatrixShortcuts = APP_SHORTCUT_GUIDE_GROUPS
    .find((group) => group.id === "page-actions")
    ?.items.filter((item) => item.context === "CodeMatrix");
  assert.deepEqual(codeMatrixShortcuts?.map(({ keys }) => keys), [["Ctrl", "Enter"], ["Ctrl", "S"]]);
  assert.deepEqual(APP_SHORTCUT_GUIDE_GROUPS.find((group) => group.id === "page-actions")
    ?.items.filter((item) => item.label === "Back to notebook preparation").map(({ keys }) => keys),
  [["Alt", "Left"], ["Command", "["]]);
});

test("ignores repeats and shortcuts with conflicting modifiers", () => {
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ ctrlKey: true, key: "k", repeat: true })), null);
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ altKey: true, ctrlKey: true, key: "1" })), null);
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ altKey: true, ctrlKey: true, shiftKey: true, key: "L" })), null);
});

test("does not open the guide while the user is typing", () => {
  const editableTarget = { closest: () => ({}) };
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ key: "?", target: editableTarget })), null);
  assert.deepEqual(resolveAppKeyboardShortcut(keyboardEvent({ key: "?" })), {
    action: "open-shortcut-guide",
  });
  assert.deepEqual(resolveAppKeyboardShortcut(keyboardEvent({ key: "?", shiftKey: true })), {
    action: "open-shortcut-guide",
  });
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ ctrlKey: true, key: "?" })), null);
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ metaKey: true, key: "?" })), null);
  assert.equal(resolveAppKeyboardShortcut(keyboardEvent({ altKey: true, key: "?" })), null);
});

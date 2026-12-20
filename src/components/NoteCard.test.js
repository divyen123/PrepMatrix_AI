import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("notes show their title last, hide legacy priority and expose one action menu", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });
  try {
    const { default: NoteCard } = await vite.ssrLoadModule("/src/components/NoteCard.jsx");
    const render = completed => renderToStaticMarkup(React.createElement(NoteCard, {
      note: { id: "one", topic: "Trees", details: "Traversal order", priority: "High" },
      folder: "Data structures", completed, selected: false,
    }));
    for (const completed of [true, false]) {
      const html = render(completed);
      assert.match(html, /Data structures[\s\S]*Traversal order<\/p><h4>Trees<\/h4><\/div>/u);
      assert.match(html, /aria-label="Actions for Trees"[^>]*aria-haspopup="menu"/u);
      assert.match(html, /aria-label="Select Trees"/u);
      assert.doesNotMatch(html, /High|priority|note-status|note-card-actions|>Open<|>Resolved<|Add to planner|Delete|Archive/u);
      assert.equal(html.includes('class="note-card is-resolved"'), completed);
      assert.equal(html.includes('class="note-completed">Completed</span>'), completed);
    }
  } finally {
    await vite.close();
  }
});

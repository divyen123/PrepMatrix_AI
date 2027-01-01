import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const tableReply = `3. **Concrete example**

| Step | Operation | Front | Rear | Queue (array) | Comment |
| --- | --- | ---: | ---: | --- | --- |
| 1 | Init \`cap=5\` | -1 | -1 | \`[_ _ _ _ _]\` | Empty |
| 2 | Enqueue 10 | 0 | 0 | \`[10 _ _ _ _]\` | |
| 3 | Enqueue 20 | 0 | 1 | \`[10 20 _ _ _]\` |`;

const fencedCodeReply = [
  "A readable example:",
  "``` python",
  "def flatten(matrix):",
  "    return [value for row in matrix for value in row]",
  "",
  "print(\"<script>not markup</script>\")",
  "```",
  "Use it when the input is a list of lists.",
].join("\n");

test("renders answer tables as aligned semantic markup instead of raw pipe text", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: ChatMessageText } = await vite.ssrLoadModule(
      "/src/components/ChatMessageText.jsx",
    );
    const markup = renderToStaticMarkup(React.createElement(ChatMessageText, {
      text: tableReply,
    }));

    assert.match(markup, /<table class="chat-markdown-table">/u);
    assert.match(markup, /<thead><tr>/u);
    assert.match(markup, /<tbody><tr>/u);
    assert.equal(markup.match(/<th\b/gu)?.length, 6);
    assert.equal(markup.match(/<td\b/gu)?.length, 18);
    assert.match(markup, /data-align="right"[^>]*>Front/u);
    assert.match(markup, /<code class="chat-inline-code">cap=5<\/code>/u);
    assert.doesNotMatch(markup, /\| Step \||\| --- \||`cap=5`/u);
  } finally {
    await vite.close();
  }
});

test("keeps ordinary pipe prose while preserving lists and safe inline formatting", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: ChatMessageText } = await vite.ssrLoadModule(
      "/src/components/ChatMessageText.jsx",
    );
    const markup = renderToStaticMarkup(React.createElement(ChatMessageText, {
      text: "Choose A | B without a delimiter.\n- **Review** `FIFO`\n• __Keep indentation__\n2. Explain the result",
    }));

    assert.doesNotMatch(markup, /<table/u);
    assert.match(markup, /<p class="chat-paragraph">Choose A \| B without a delimiter\.<\/p>/u);
    assert.match(markup, /<ul class="chat-bullet-list">/u);
    assert.match(markup, /<strong>Review<\/strong> <code class="chat-inline-code">FIFO<\/code>/u);
    assert.match(markup, /<strong>Keep indentation<\/strong>/u);
    assert.match(markup, /<ol class="chat-num-list" start="2">/u);
  } finally {
    await vite.close();
  }
});

test("renders fenced source code in a labelled compiler-style block", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: ChatMessageText } = await vite.ssrLoadModule(
      "/src/components/ChatMessageText.jsx",
    );
    const markup = renderToStaticMarkup(React.createElement(ChatMessageText, {
      text: fencedCodeReply,
    }));

    assert.match(markup, /class="assistant-code-block"/u);
    assert.match(markup, /class="assistant-code-language">Python<\/span>/u);
    assert.match(markup, /<pre><code>def flatten\(matrix\):\n {4}return/u);
    assert.match(markup, /&lt;script&gt;not markup&lt;\/script&gt;/u);
    assert.match(markup, /aria-label="Copy Python code"/u);
    assert.doesNotMatch(markup, /``` python|```<\/p>/u);
  } finally {
    await vite.close();
  }
});

test("offers Execute only for AI code that CodeMatrix can run", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: ChatMessageText } = await vite.ssrLoadModule(
      "/src/components/ChatMessageText.jsx",
    );
    const executableMarkup = renderToStaticMarkup(React.createElement(ChatMessageText, {
      onExecuteCode: () => {},
      text: fencedCodeReply,
    }));
    const proseMarkup = renderToStaticMarkup(React.createElement(ChatMessageText, {
      onExecuteCode: () => {},
      text: "```markdown\n# Study plan\n```",
    }));

    assert.match(executableMarkup, /class="assistant-code-execute"/u);
    assert.match(executableMarkup, /aria-label="Execute Python code in CodeMatrix"/u);
    assert.match(executableMarkup, />Execute<\/span>/u);
    assert.doesNotMatch(proseMarkup, /assistant-code-execute|>Execute<\/span>/u);
  } finally {
    await vite.close();
  }
});

test("uses the same fenced-code renderer in voice assistant answers", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: VoiceAssistantOverlay } = await vite.ssrLoadModule(
      "/src/components/VoiceAssistantOverlay.jsx",
    );
    const markup = renderToStaticMarkup(React.createElement(VoiceAssistantOverlay, {
      reply: fencedCodeReply,
      voiceStatus: "answered",
    }));

    assert.match(markup, /class="voice-reply-body"/u);
    assert.match(markup, /class="assistant-code-block"/u);
    assert.match(markup, /class="assistant-code-language">Python<\/span>/u);
    assert.match(markup, /<pre><code>def flatten\(matrix\):\n {4}return/u);
  } finally {
    await vite.close();
  }
});

test("keeps wide answer tables contained and aligned in the chat message", async () => {
  const stylesheet = await readFile(new URL("../App.css", import.meta.url), "utf8");

  assert.match(
    stylesheet,
    /\.sidebar-chatbot-portal \.chat-message\.assistant:has\(\.chat-table-scroll\)\s*\{[\s\S]*?max-width:\s*100%\s*!important;/u,
  );
  assert.match(
    stylesheet,
    /\.sidebar-chatbot-portal \.chat-table-scroll\s*\{[\s\S]*?width:\s*100%;[\s\S]*?overflow-x:\s*auto;/u,
  );
  assert.match(
    stylesheet,
    /\.sidebar-chatbot-portal \.chat-markdown-table th,[\s\S]*?text-align:\s*left;[\s\S]*?vertical-align:\s*top;[\s\S]*?white-space:\s*normal\s*!important;/u,
  );
  assert.match(
    stylesheet,
    /\.assistant-code-block\s*\{[\s\S]*?max-width:\s*100%;[\s\S]*?background:\s*#090e1a;/u,
  );
  assert.match(
    stylesheet,
    /\.assistant-code-viewport\s*\{[\s\S]*?overflow-x:\s*auto;/u,
  );
  assert.match(
    stylesheet,
    /\.assistant-code-block pre\s*\{[\s\S]*?white-space:\s*pre\s*!important;/u,
  );
});

test("sets maths in textbook notation and leaves money and code alone", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: ChatMessageText } = await vite.ssrLoadModule("/src/components/ChatMessageText.jsx");
    const markup = renderToStaticMarkup(React.createElement(ChatMessageText, {
      text: [
        "Energy is $E = mc^2$, so **use $c$ in m/s**.",
        "$$",
        "x = \\frac{-b}{2a}",
        "$$",
        "* Area: \\(\\pi r^2\\)",
        "It costs $5 or $6. Use `$HOME$`.",
        "```sh",
        "$$",
        "```",
      ].join("\n"),
    }));
    // Until the maths fonts load, the typed form is shown, so nothing is ever blank.
    assert.deepEqual([...markup.matchAll(/<span class="math-text([^"]*)"[^>]*>([^<]*)<\/span>/gu)].map(([, kind, tex]) => [kind, tex]), [
      [" is-plain", "E = mc^2"],
      [" is-plain", "c"],
      [" is-display is-plain", "x = \\frac{-b}{2a}"],
      [" is-plain", "\\pi r^2"],
    ]);
    assert.match(markup, /<strong>use <span[^>]*>c<\/span> in m\/s<\/strong>/u);
    assert.match(markup, /It costs \$5 or \$6\. Use <code[^>]*>\$HOME\$<\/code>/u);
    assert.equal(markup.match(/\$\$/gu)?.length, 1, "only the code block still shows its dollar signs");
  } finally {
    await vite.close();
  }
});

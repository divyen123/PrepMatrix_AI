import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";
import { normalizeResumeDraft, normalizeResumeLayout } from "../utils/resumeBuilder.js";

const pageSource = readFileSync(new URL("./ResumeBuilderPage.jsx", import.meta.url), "utf8");
const stylesheet = readFileSync(new URL("./ResumeBuilderPage.css", import.meta.url), "utf8");
const paperStyles = readFileSync(new URL("./ResumePaper.css", import.meta.url), "utf8");

test("renders the Share popover between New and Analyze in the live preview toolbar", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: ResumeWorkspace } = await vite.ssrLoadModule(
      "/src/pages/ResumeWorkspace.jsx",
    );
    const workspace = React.createElement(ResumeWorkspace, {
      academicProfile: { academicTrack: "Engineering & Technology" },
      resumeBuilder: {},
      userProfile: { email: "learner@example.com", username: "Learner" },
    });
    const markup = renderToStaticMarkup(React.createElement(MemoryRouter, null, workspace));
    const toolbar = markup.match(
      /<div class="resume-preview-panel__tools">([\s\S]*?)<\/header>/u,
    )?.[1] || "";

    assert.match(toolbar, /aria-label="Start a new resume"/u);
    for (const action of ["Undo", "Redo"]) {
      const button = toolbar.match(new RegExp('<button[^>]*aria-label="' + action + '"[^>]*>(.*?)</button>', "u"));
      assert.ok(button, action + " should be available in the preview toolbar");
      assert.match(button[1], /^<svg.*<\/svg>$/u);
      assert.match(button[0], /disabled/u);
    }
    assert.match(toolbar, />New<\/span>/u);
    assert.match(toolbar, />Share<\/span>/u);
    assert.match(toolbar, /role="dialog"[^>]*popover="auto"/u);
    assert.match(toolbar, /Create shared copy/u);
    assert.match(toolbar, /resume-preview-analyze-button/u);
    assert.match(toolbar, />Analyze<\/span>/u);
    assert.match(toolbar, /aria-label="Open full screen resume preview"/u);
    assert.ok(
      toolbar.indexOf("Start a new resume") < toolbar.indexOf(">Share</span>")
        && toolbar.indexOf(">Share</span>") < toolbar.indexOf("Analyze")
        && toolbar.indexOf("Analyze") < toolbar.indexOf("Open full screen resume preview"),
      "Expected New, Share, Analyze, then full screen",
    );
  } finally {
    await vite.close();
  }
});

test("uses an accessible two-column name-only template selector", () => {
  const selectorStart = pageSource.indexOf('className="resume-template-grid"');
  const selectorEnd = pageSource.indexOf("\n              </div>", selectorStart);
  const selectorSource = pageSource.slice(selectorStart, selectorEnd);
  const gridRules = [...stylesheet.matchAll(/\.resume-template-grid\s*\{([^}]*)\}/gu)]
    .map((match) => match[1]);

  assert.ok(selectorStart >= 0);
  assert.match(selectorSource, /RESUME_TEMPLATES\.map/u);
  assert.match(selectorSource, /role="group" aria-label="Resume templates"/u);
  assert.match(selectorSource, /<strong>\{template\.label\}<\/strong>/u);
  assert.match(selectorSource, /aria-pressed=\{layout\.template === template\.id\}/u);
  assert.doesNotMatch(selectorSource, /<small|template\.description|resume-template-mini/u);
  assert.ok(
    gridRules.some((rule) => /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/u.test(rule)),
  );
  assert.ok(gridRules.every((rule) => !/grid-template-columns:\s*1fr/u.test(rule)));
});

test("provides a distinct live-preview modifier for every premium template", () => {
  ["executive", "minimal", "editorial", "signature", "horizon"].forEach((template) => {
    assert.match(paperStyles, new RegExp(`\\.resume-paper--${template}\\b`, "u"));
  });
});

test("offers accessible two-column font choices and shares the chosen font with PDF export", () => {
  const selectorStart = pageSource.indexOf('className="resume-font-grid"');
  const selectorEnd = pageSource.indexOf('\n                </div>', selectorStart);
  const selectorSource = pageSource.slice(selectorStart, selectorEnd);

  assert.ok(selectorStart >= 0);
  assert.match(selectorSource, /role="radiogroup" aria-label="Resume font style"/u);
  assert.match(selectorSource, /RESUME_FONTS\.map/u);
  assert.match(selectorSource, /type="radio"/u);
  assert.match(selectorSource, /updateLayout\(\{ fontFamily: fontOption\.id \}\)/u);
  assert.match(stylesheet, /\.resume-font-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/u);
  assert.match(paperStyles, /font-family:\s*var\(--resume-font-family/u);
  assert.match(paperStyles, /box-sizing:\s*border-box/u);
  assert.match(pageSource, /resume-paper--font-\$\{layout\.fontFamily\}/u);
  assert.match(paperStyles, /\.resume-paper:not\(\.resume-paper--font-template\)\s*\{[\s\S]*?--font-family-base:\s*var\(--resume-font-family\)[\s\S]*?--font-family-display:\s*var\(--resume-font-family\)/u);
  assert.match(paperStyles, /\.resume-paper:not\(\.resume-paper--font-template\)[\s\S]*?font-family:\s*inherit/u);
  assert.doesNotMatch(paperStyles, /color-mix\(in srgb, var\(--resume-accent\)/u);
  assert.match(pageSource, /prepareResumeDownload\(previewPaperRef\.current/u);
  assert.match(pageSource, /aria-controls=\{exportMenuOpen \? "resume-export-format-options"[\s\S]*?aria-expanded=\{exportMenuOpen\}[\s\S]*?aria-label="Export resume"/u);
  assert.match(pageSource, /aria-label="Choose an export format"[\s\S]*?>PDF<\/strong>[\s\S]*?>PNG<\/strong>/u);
  assert.match(pageSource, /onClick=\{\(\) => selectExportFormat\("pdf"\)\}[\s\S]*?selectExportFormat\("png"\)/u);
  assert.match(pageSource, /aria-label="Export resume"[\s\S]*?setExportMenuOpen\(\(open\) => !open\)/u);
  assert.match(pageSource, /event\.key !== "Escape"[\s\S]*?setExportMenuOpen\(false\)/u);
  assert.doesNotMatch(pageSource, /Generate PDF|Re-generate PDF/u);
  assert.ok(pageSource.indexOf("await prepareResumeDownload(") < pageSource.indexOf("await api.generateResume("),
    "Prepare the downloadable bytes before consuming a generation");
  assert.match(pageSource, /target=\{href\.startsWith\("http"\) \? "_blank"/u);
  assert.match(pageSource, /rel="noopener noreferrer" target="_blank"/u);
});

test("renders Skills and Tools with content-sized columns and wrapping badges in the same row", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { ResumePreview } = await vite.ssrLoadModule("/src/pages/ResumeBuilderPage.jsx");
    const markup = renderToStaticMarkup(React.createElement(ResumePreview, {
      draft: normalizeResumeDraft({
        personal: { fullName: "Avery Sharma" },
        skills: ["React", "Accessibility"],
        tools: ["VS Code", "Git", "GitHub"],
      }),
      layout: normalizeResumeLayout(),
    }));
    const skillsHeading = markup.indexOf("<h2>Skills</h2>");
    const toolsHeading = markup.indexOf("<h2>Tools</h2>");
    const experienceHeading = markup.indexOf("<h2>Experience</h2>");

    assert.ok(skillsHeading >= 0);
    assert.ok(toolsHeading > skillsHeading);
    assert.ok(experienceHeading < 0 || toolsHeading < experienceHeading);
    assert.match(markup, /class="resume-paper__skills-tools-row"[\s\S]*?<h2>Skills<\/h2>[\s\S]*?<h2>Tools<\/h2>/u);
    assert.match(markup, />VS Code<\/span>/u);
    assert.match(markup, />GitHub<\/span>/u);
    assert.match(paperStyles, /\.resume-paper__skills-tools-row\s*\{[^}]*?display:\s*flex/u);
    assert.match(paperStyles, /\.resume-paper__skills-tools-row > \.resume-paper__section\s*\{[^}]*?flex:\s*1\s+1\s+max-content/u);
    assert.match(paperStyles, /\.resume-paper__skills\s*\{[\s\S]*?flex-wrap:\s*wrap/u);
    assert.match(paperStyles, /\.resume-paper__skills span\s*\{[\s\S]*?white-space:\s*nowrap[\s\S]*?overflow-wrap:\s*normal/u);
    assert.match(pageSource, /label="Tools"[\s\S]*?optional[\s\S]*?tools:\s*parseSkillsInput/u);
    assert.match(pageSource, /placeholder=\{curriculumExamples\.resumeToolsPlaceholder\}/u);
  } finally {
    await vite.close();
  }
});

test("gates the workspace intro on both initial resume requests and reveals the ready page", () => {
  assert.match(pageSource, /<ResumeBuilderIntro phase=\{introState\.phase\}/u);
  assert.match(pageSource, /loadResumeHistory\(\)\.finally\([\s\S]*?history_settled/u);
  assert.match(pageSource, /getResumeBuilderStatus[\s\S]*?\.finally\(\(\) => \{[\s\S]*?quota_settled/u);
  assert.match(pageSource, /type: "minimum_elapsed"/u);
  assert.match(pageSource, /type: "exit_finished"/u);
  assert.match(pageSource, /introActive \? "is-entry-loading" : "resume-builder-page-entry"/u);
  assert.match(stylesheet, /\.resume-builder-page\.is-entry-loading\s*\{[\s\S]*?display:\s*none/u);
});

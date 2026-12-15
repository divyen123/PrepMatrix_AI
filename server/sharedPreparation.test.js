import assert from "node:assert/strict";
import test from "node:test";
import { MAX_LEARNING_ARTIFACT_HISTORY } from "../src/utils/learningNotebook.js";
import { getSavedMedicalTrainingNotes } from "../src/utils/medicalTrainingClient.js";
import { getSavedPlacementNotes } from "../src/utils/startLearningWorkspace.js";
import { guideItem, medicalItem } from "../src/utils/studyContent.js";
import { hasMedicalTrainingModule } from "./medicalTrainingChat.js";
import { preparationFromShare, savedPreparation, saveSharedPreparation } from "./sharedPreparation.js";
import { studySections } from "./studyShareRoutes.js";

const engineer = { _id: "recipient", academicLevel: "Undergraduate / Bachelor's", degree: "B.Tech", department: "IT" };
const clinician = { _id: "recipient", academicLevel: "Medical / Health Sciences", degree: "MBBS", department: "Medicine" };
const phase = { title: "Review", description: "Revisit the topic.", actions: ["Practice", "Reflect"] };
const placement = guideItem({
  targetRole: "Engineer", overview: "Study guide",
  topics: [
    {
      id: "private", title: "Queue", explanation: "FIFO.", whyItMatters: "Scheduling.",
      interviewQuestions: [{ id: "private", question: "Which item is first?", guidance: "The oldest item." }],
      practiceSteps: ["Trace a queue."], attempts: ["private"],
    },
    { title: "Omitted", explanation: "Excluded from the link." },
  ],
  preparationPlan: [phase],
});
const medical = medicalItem({
  trainingTitle: "Reasoning lab", overview: "Fictional scenarios",
  modules: [{
    id: "private", title: "Case A", conceptOverview: "Practice comparisons.", whyItMatters: "Recognize patterns.",
    fictionalCase: { summary: "Fictional example", learningObjective: "Compare findings.", file: "private" },
    reasoningSteps: [{ prompt: "What changed?", explanation: "Compare the observations.", response: "private" }],
    differentials: [{ name: "Option", rationale: "A pattern.", distinguishingClues: ["First clue"] }],
    investigations: [{ name: "Observation", rationale: "Compare", expectedPattern: "Example" }],
    vivaChecks: [{ question: "Explain the pattern.", guidance: "Describe the differences." }],
    practiceSteps: ["Review"], redFlags: ["Uncertainty"], managementPrinciples: ["Recognize limits"],
  }],
  trainingPlan: [phase],
});

function snapshot(item, id = "secret-link") {
  const parts = item.sections.filter(s => s.title !== "Omitted");
  return { _id: id, ...item, sections: studySections(parts, item.type) };
}

test("only selected placement exercises and plans survive a round trip, without hidden IDs or progress", () => {
  const item = structuredClone(placement);
  item.sections[1].detail.interviewQuestions[0].attempt = "private";
  item.sections[1].detail.id = "private";
  const share = snapshot(item);
  assert.doesNotMatch(JSON.stringify(share.sections), /private|Omitted/);
  const guide = preparationFromShare(share);
  assert.equal(guide.targetRole, "Engineer");
  assert.equal(guide.topics.length, 1);
  assert.equal(guide.topics[0].interviewQuestions[0].guidance, "The oldest item.");
  assert.deepEqual(guide.topics[0].practiceSteps, ["Trace a queue."]);
  assert.deepEqual(guide.preparationPlan[0].actions, phase.actions);
  assert.deepEqual(guideItem(guide).sections, placement.sections.filter(s => s.title !== "Omitted"));
  assert.doesNotMatch(JSON.stringify(guide), /private|secret-link/);
});

test("medical guides retain fictional scenarios, reasoning exercises, references, viva checks and plan", () => {
  const guide = preparationFromShare(snapshot(medical));
  assert.deepEqual(medicalItem(guide), medical);
  assert.equal(guide.modules[0].reasoningSteps[0].explanation, "Compare the observations.");
  assert.equal(guide.modules[0].vivaChecks[0].guidance, "Describe the differences.");
  assert.match(guide.educationalNotice, /Educational/);
  assert.doesNotMatch(JSON.stringify(guide), /private|secret-link/);
});

test("visible text wins over stale, mismatched or oversized metadata, including on older links", () => {
  const edited = snapshot(medical);
  edited.sections[1].text = "Revised case";
  assert.equal(studySections(edited.sections, "medical")[1].detail, undefined);
  const module = preparationFromShare(edited).modules[0];
  assert.equal(module.conceptOverview, "Revised case");
  assert.deepEqual(module.vivaChecks, []);
  const legacy = snapshot(placement);
  legacy.sections = legacy.sections.map(({ title, text, group }) => ({ title, text, group }));
  const guide = preparationFromShare(legacy);
  assert.equal(guide.overview, "Study guide");
  assert.match(guide.topics[0].explanation, /The oldest item/);
  assert.match(guide.preparationPlan[0].description, /Reflect/);
  assert.ok(preparationFromShare({ ...legacy, sections: [legacy.sections[2]] }).topics.length);
  const text = "📚".repeat(3300);
  const large = snapshot(guideItem({ topics: [{ title: "Long", explanation: text }] }));
  assert.equal(preparationFromShare(large).topics.map(t => t.explanation).join(""), text);
  assert.equal(preparationFromShare({ ...legacy, sections: Array(13).fill(legacy.sections[1]) }), null);
});

function workspaceStore() {
  const docs = [];
  function match(filter) {
    return docs.find(doc => Object.entries(filter).every(([key, value]) => {
      if (key.endsWith(".history.id")) return doc[key.split(".")[0]]?.history?.some(row => row.id === value);
      return doc[key] === value;
    }));
  }
  const collection = {
    findOne: async filter => match(filter),
    insertOne: async doc => docs.push(doc),
    updateOne: async (filter, update) => {
      const doc = match(filter);
      assert.ok(doc);
      for (const [key, value] of Object.entries(update.$set)) {
        const [field, prop] = key.split(".");
        if (prop) doc[field][prop] = value;
        else doc[field] = value;
      }
      for (const [key, value] of Object.entries(update.$push || {})) {
        const [field, prop] = key.split(".");
        doc[field][prop].splice(value.$position, 0, ...value.$each);
      }
      return { matchedCount: 1 };
    },
  };
  return { docs, collection(name) { assert.equal(name, "learningNotebooks"); return collection; } };
}

for (const [item, user, field, kind, list] of [
  [placement, engineer, "careerPreparation", "placement-workspace", getSavedPlacementNotes],
  [medical, clinician, "medicalTraining", "medical-training-workspace", getSavedMedicalTrainingNotes],
]) {
  test(item.type + " imports reuse the profile workspace, preserve other guides and reopen without resetting pins", async () => {
    const db = workspaceStore();
    const req = { user, academicProfileId: "a" };
    const share = snapshot(item);
    const first = await saveSharedPreparation(db, req, share);
    assert.equal(first.status, 201);
    const doc = db.docs[0];
    assert.equal(doc.artifactKind, kind);
    assert.equal(doc.userId, user._id);
    assert.equal(doc.academicProfileId, "a");
    assert.doesNotMatch(JSON.stringify(doc), /secret-link|private|Omitted/);
    doc[field].history[0].pinned = true;
    const second = await saveSharedPreparation(db, req, snapshot(item, "second-link"));
    assert.equal(second.body.notebookId, first.body.notebookId);
    assert.notEqual(second.body.historyId, first.body.historyId);
    const again = await saveSharedPreparation(db, req, { ...share, title: "Changed afterwards" });
    assert.equal(again.status, 200);
    assert.deepEqual(again.body, first.body);
    assert.deepEqual(await savedPreparation(db, req, share), first.body);
    const notes = list([{ ...doc, id: first.body.notebookId }]);
    assert.equal(notes.length, 2);
    assert.equal(notes[0].historyId, first.body.historyId);
    assert.equal(notes[0].title, item.title);
    assert.equal(notes[0].pinned, true);
    if (item.type === "medical") {
      const oldModule = notes[0].analysis.modules[0].id;
      assert.notEqual(oldModule, notes[1].analysis.modules[0].id);
      assert.ok(hasMedicalTrainingModule(doc, oldModule, user));
    }
    assert.equal(db.docs.length, 1);
    const other = await saveSharedPreparation(db, { ...req, academicProfileId: "b" }, share);
    assert.notEqual(other.body.notebookId, first.body.notebookId);
    doc[field].history = Array.from({ length: MAX_LEARNING_ARTIFACT_HISTORY }, (_, i) => ({ ...doc[field].history[0], id: String(i) }));
    assert.equal((await saveSharedPreparation(db, req, share)).status, 409);
    assert.equal(doc[field].history.at(-1).id, String(MAX_LEARNING_ARTIFACT_HISTORY - 1));
  });
}

test("an older placement workspace keeps its original guide when its first shared guide is added", async () => {
  const db = workspaceStore();
  const req = { user: engineer, academicProfileId: "a" };
  const doc = {
    _id: "original", userId: engineer._id, academicProfileId: "a", artifactKind: "placement-workspace",
    updatedAt: new Date(1000),
    careerPreparation: { topicAnalysis: { targetRole: "Analyst", topics: [{ title: "Charts" }] } },
  };
  db.docs.push(doc);
  const saved = await saveSharedPreparation(db, req, snapshot(placement));
  assert.equal(saved.body.notebookId, "original");
  assert.equal(doc.careerPreparation.history[1].analysis.targetRole, "Analyst");
  assert.equal(doc.careerPreparation.history[1].generatedAt, new Date(1000).toISOString());
  assert.equal(doc.careerPreparation.history[0].id, saved.body.historyId);
});

test("generated numeric IDs do not prevent saving a text-only medical guide", async () => {
  const db = workspaceStore();
  const req = { user: clinician, academicProfileId: "a" };
  const share = {
    _id: "27", type: "medical", title: "Text-only guide",
    sections: [{ title: "Older material", text: "Older historical notes." }],
  };
  assert.match(preparationFromShare(share).modules[0].id, /\d{10}/u);
  assert.equal((await saveSharedPreparation(db, req, share)).status, 201);
  const contact = { ...share, _id: "another", sections: [{ title: "Notes", text: "Call 1234567890" }] };
  assert.equal((await saveSharedPreparation(db, req, contact)).body.code, "LEARNING_MEDICAL_TRAINING_UNSAFE");
});

test("incompatible profiles and unsafe medical text are rejected before creating a workspace", async () => {
  const db = workspaceStore();
  const req = { user: clinician, academicProfileId: "a" };
  assert.equal((await saveSharedPreparation(db, req, snapshot(placement))).status, 403);
  assert.equal((await saveSharedPreparation(db, { ...req, user: engineer }, snapshot(medical))).status, 403);
  const unsafe = snapshot(medical);
  unsafe.sections[1].text = "Patient name: Example Person";
  assert.equal((await saveSharedPreparation(db, req, unsafe)).body.code, "LEARNING_MEDICAL_TRAINING_UNSAFE");
  assert.equal(db.docs.length, 0);
});

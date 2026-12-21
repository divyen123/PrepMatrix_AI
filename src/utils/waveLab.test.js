import assert from "node:assert/strict";
import test from "node:test";
import { buildWaveTrace, DEFAULT_WAVE, voltageAt, WAVE_PRESETS } from "./waveLab.js";

const [clean, weak] = WAVE_PRESETS;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " differs from " + b);

test("analog amplitude and frequency set the height and period of a clean sinusoid", () => {
  for (const frequency of [1, 3, 6]) {
    const settings = { ...DEFAULT_WAVE, ...clean, amplitude: 1.5, frequency };
    const period = 1 / frequency;
    close(voltageAt(settings, 0).sent, 0);
    close(voltageAt(settings, period / 4).received, 1.5);
    close(voltageAt(settings, 3 * period / 4).sent, -1.5);
    close(voltageAt(settings, period).received, 0);
  }
});

test("attenuation affects voltage before the same reproducible bounded noise is added", () => {
  const a = { ...DEFAULT_WAVE, attenuation: 0 };
  const b = { ...a, attenuation: 80 };
  for (const { t, sent, received } of buildWaveTrace(a)[0].trace.points) {
    const point = voltageAt(b, t);
    assert.ok(Math.abs(received - sent) <= a.noise);
    close(point.sent, sent);
    close(point.received - sent * .2, received - sent);
    close(voltageAt({ ...b, noise: 0 }, t).received, .2 * sent);
  }
});

test("each digital half cycle carries one bit and transitions have vertical edges", () => {
  for (let frequency = 1; frequency <= 6; frequency++) {
    const frames = buildWaveTrace({ ...DEFAULT_WAVE, ...clean, mode: "digital", frequency });
    const { points, samples, errors } = frames[0].trace;
    assert.ok(frames.every(f => f.title && f.description && f.trace === frames[0].trace));
    assert.equal(samples.map(p => p.sentBit).join(""), "10".repeat(frequency));
    assert.equal(errors, 0);
    const edges = points.filter((p, i) => p.t === points[i - 1]?.t);
    assert.equal(edges.length, 2 * frequency - 1);
    edges.forEach((p, i) => close(p.t, (i + 1) / (2 * frequency)));
    samples.forEach(({ t }, i) => close(t, (i + .5) / (2 * frequency)));
  }
});

test("the weak link demonstration produces reproducible threshold errors", () => {
  for (let frequency = 1; frequency <= 6; frequency++) {
    const config = { ...DEFAULT_WAVE, ...weak, frequency, mode: "digital" };
    const { errors, samples } = buildWaveTrace(config)[0].trace;
    assert.ok(errors > 0);
    assert.equal(errors, samples.filter(p => p.sentBit !== Number(p.received >= 0)).length);
    assert.deepEqual(buildWaveTrace(config)[0].trace.samples, samples);
  }
});

test("the dashed reference isolates attenuation before interference, including at bit transitions", () => {
  for (const mode of ["analog", "digital"]) {
    const settings = { ...DEFAULT_WAVE, ...weak, mode };
    const frames = buildWaveTrace(settings);
    assert.deepEqual(frames.map(f => !!f.showReference), [false, true, true, false]);
    const cleanFrames = buildWaveTrace({ ...settings, noise: 0 });
    assert.ok(cleanFrames.every(f => !f.showReference));
    frames[1].trace.points.forEach((p, i) => close(p.attenuated, cleanFrames[1].trace.points[i].received));
  }
});

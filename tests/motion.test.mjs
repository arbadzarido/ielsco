// Run: npm test. Shared IELSco x Elco motion contract (src/lib/motion.ts; Elco has the same tokens in lib/motion.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dur, ease, easeOutCubic, rollValue, stagger, staggerDelay, transitions } from "../src/lib/motion.ts";

test("timings follow the shared motion contract", () => {
  assert.ok(dur.fast >= 150 && dur.base <= 250, "interactions 150–250 ms");
  assert.ok(dur.section >= 200 && dur.section <= 350, "sections 200–350 ms");
  assert.ok(dur.exit < dur.section, "exits are faster than entrances");
  assert.ok(stagger >= 30 && stagger <= 50, "stagger 30–50 ms");
  assert.match(ease.out, /^cubic-bezier/);
  assert.deepEqual(transitions.enter.ease, [0.2, 0.7, 0.2, 1]);
  const { stiffness, damping, mass } = transitions.spring;
  const ratio = damping / (2 * Math.sqrt(stiffness * mass));
  assert.ok(ratio >= 0.85 && ratio < 1.2, `spring has little bounce (damping ratio ${ratio.toFixed(2)})`);
});

test("stagger delays are capped so long lists never wait", () => {
  assert.equal(staggerDelay(0), 0);
  assert.equal(staggerDelay(3), 3 * stagger);
  assert.equal(staggerDelay(50), 8 * stagger);
  assert.equal(staggerDelay(-1), 0);
});

test("rolling numbers ease out and land exactly on the target", () => {
  assert.equal(easeOutCubic(0), 0); assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);
  assert.equal(rollValue(0, 120, 1), 120);
  assert.equal(rollValue(10, 20, 0), 10);
  assert.equal(rollValue(0, 1, 0.5, 2), 0.88);
  assert.equal(rollValue(100, 40, 1), 40);
});

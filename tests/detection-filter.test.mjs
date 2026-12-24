import test from "node:test";
import assert from "node:assert/strict";
import { confirmDetections } from "../src/lib/detectionFilter.ts";

const d = (cls, score, bbox = [10, 10, 100, 100]) => ({ class: cls, score, bbox });

test("a weak one-frame detection is ignored", () => {
  assert.equal(confirmDetections([d("car", 0.5)], []).length, 0);
});
test("a repeated detection is confirmed", () => {
  assert.equal(confirmDetections([d("car", 0.5)], [[d("car", 0.45)]]).length, 1);
});
test("a confident detection is reported immediately", () => {
  assert.equal(confirmDetections([d("bus", 0.8)], []).length, 1);
});
test("non-hazards need a higher score", () => {
  assert.equal(confirmDetections([d("book", 0.45)], [[d("book", 0.45)]]).length, 0);
});
test("hazards are listed before bigger harmless objects", () => {
  const out = confirmDetections([d("couch", 0.9, [0, 0, 500, 400]), d("person", 0.9)], []);
  assert.equal(out[0].class, "person");
});

import test from "node:test";
import assert from "node:assert/strict";
import { STORY_INTRO, storyDistanceCm, zoneFor } from "../src/lib/scrollStory.ts";
import { classifyDistance } from "../src/lib/netrasense.ts";

const zoneAt = (t) => zoneFor(storyDistanceCm(STORY_INTRO + t * (1 - STORY_INTRO)));

test("each zone gets an equal share of the scroll", () => {
  assert.equal(zoneAt(0.12), "Normal");
  assert.equal(zoneAt(0.37), "Warning");
  assert.equal(zoneAt(0.62), "Alarming");
  assert.equal(zoneAt(0.87), "Collision");
});

test("the obstacle starts outside the range and never reaches the wearer", () => {
  assert.ok(storyDistanceCm(0) > 400);
  assert.ok(storyDistanceCm(1) > 0);
});

test("zone boundaries match classifyDistance", () => {
  assert.equal(zoneFor(301), "Normal");
  assert.equal(zoneFor(300), "Warning");
  assert.equal(zoneFor(100), "Warning");
  assert.equal(zoneFor(99), "Alarming");
  assert.equal(zoneFor(50), "Alarming");
  assert.equal(zoneFor(49), "Collision");
});

test("the story never disagrees with the app's own classifier", () => {
  for (let cm = 0; cm <= 450; cm += 0.5) {
    assert.equal(zoneFor(cm), classifyDistance(cm), `at ${cm} cm`);
  }
});

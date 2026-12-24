import test from "node:test";
import assert from "node:assert/strict";
import {
  announcement,
  createCard,
  decodeCard,
  displayName,
  encodeCard,
  MAX_FIELD,
} from "../src/lib/nameCards.ts";

test("a card survives the trip through a QR code", () => {
  const card = createCard({ title: "Dr", name: "Jose", role: "your doctor" });
  assert.deepEqual(decodeCard(encodeCard(card)), card);
});

test("every card gets its own id", () => {
  const a = createCard({ name: "Mia" });
  const b = createCard({ name: "Mia" });
  assert.notEqual(a.id, b.id);
});

test("other QR codes and broken cards are rejected", () => {
  assert.equal(decodeCard("https://example.com"), null);
  assert.equal(decodeCard("NETRASENSE-CARD:1:{not json"), null);
  assert.equal(decodeCard('NETRASENSE-CARD:1:{"i":"abc","n":"Jose"}'), null);
  assert.equal(decodeCard('NETRASENSE-CARD:1:{"i":"0123456789ab","n":"  "}'), null);
});

test("fields are trimmed and capped", () => {
  const card = createCard({ title: " Ms ", name: "x".repeat(100), role: "" });
  assert.equal(card.title, "Ms");
  assert.equal(card.name.length, MAX_FIELD);
  assert.throws(() => createCard({ name: "   " }));
});

test("only a card saved on this device is announced as a known person", () => {
  const card = createCard({ title: "Dr", name: "Jose", role: "your doctor" });
  assert.equal(displayName(card), "Dr Jose");
  assert.equal(announcement(card, { ...card, savedAt: "" }), "This is Dr Jose, your doctor.");
  assert.match(
    announcement(card, undefined),
    /^This card says Dr Jose, your doctor\. It is not saved/,
  );
  assert.equal(announcement(null, undefined), "This QR code is not a NetraSense name card.");
});

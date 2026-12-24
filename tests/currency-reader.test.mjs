import test from "node:test";
import assert from "node:assert/strict";
import { HOLD_ADVICE, parseAnswer, speechFor } from "../src/lib/currencyReader.ts";

const money = (items, readable = true) =>
  JSON.stringify({ kind: "money", readable, items, text: "" });
const inr = (value, count = 1, form = "note") => ({
  code: "INR",
  currency: "Indian Rupee",
  value,
  form,
  count,
});

test("one note is named plainly", () => {
  assert.equal(speechFor(parseAnswer(money([inr(500)]))), "500 rupee note.");
});

test("several notes are listed with a total", () => {
  assert.equal(
    speechFor(parseAnswer(money([inr(500), inr(100, 2)]))),
    "500 rupee note and two 100 rupee notes. Total 700 rupees.",
  );
  assert.equal(
    speechFor(parseAnswer(money([inr(10, 3, "coin")]))),
    "Three 10 rupee coins. Total 30 rupees.",
  );
});

test("other currencies use their own unit and mixed currencies get no total", () => {
  const usd = { code: "usd", currency: "US Dollar", value: 20, form: "note", count: 1 };
  assert.equal(speechFor(parseAnswer(money([usd]))), "20 dollar note.");
  assert.equal(
    speechFor(parseAnswer(money([usd, inr(100)]))),
    "20 dollar note and 100 rupee note.",
  );
});

test("an unclear note is never guessed", () => {
  assert.equal(
    speechFor(parseAnswer(money([], false))),
    `I can see money, but not its value. ${HOLD_ADVICE}`,
  );
  assert.match(speechFor(parseAnswer(money([inr(200)], false))), /may be incomplete/);
});

test("text, nothing and broken answers", () => {
  const text = JSON.stringify({
    kind: "text",
    readable: true,
    items: [],
    text: "Paracetamol 500 mg, expires 08/2027",
  });
  assert.equal(speechFor(parseAnswer(text)), "Paracetamol 500 mg, expires 08/2027");
  assert.match(
    speechFor(parseAnswer('{"kind":"nothing","readable":false,"items":[],"text":""}')),
    /^I don't see any money/,
  );
  assert.match(speechFor(parseAnswer("not json")), /^I couldn't read that/);
  assert.match(speechFor(parseAnswer(undefined)), /^I couldn't read that/);
});

test("fenced JSON and bad items are handled", () => {
  const fenced = "```json\n" + money([inr(50), { value: -5 }, inr("abc")]) + "\n```";
  assert.equal(speechFor(parseAnswer(fenced)), "50 rupee note.");
});

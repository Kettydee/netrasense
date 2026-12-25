import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ANALOG_PINS,
  BOARD,
  DIGITAL_PINS,
  POWER_PINS,
  WIRING,
  findPin,
  morseTimeline,
} from "../src/lib/deviceLayout.ts";

const firmware = readFileSync(new URL("../arduino/ultrasonic_sensor.ino", import.meta.url), "utf8");
const firmwarePin = (name) => Number(firmware.match(new RegExp(`${name}\\s*=\\s*(\\d+)`))[1]);

test("the 3D wires go to the pins the firmware uses", () => {
  const to = (from) => WIRING.sensor.find((w) => w.from === from).to;
  assert.equal(to("TRIG"), `D${firmwarePin("TRIG_PIN")}`);
  assert.equal(to("ECHO"), `D${firmwarePin("ECHO_PIN")}`);
  assert.equal(WIRING.buzzer[0].to, `D${firmwarePin("BUZZER_PIN")}`);
  assert.equal(to("VCC"), "5V");
  assert.match(findPin(to("GND")).label, /GND/);
  assert.match(findPin(WIRING.buzzer[1].to).label, /GND/);
});

test("every wired pin exists and pin ids are unique", () => {
  const all = [...DIGITAL_PINS, ...POWER_PINS, ...ANALOG_PINS];
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  for (const w of [...WIRING.sensor, ...WIRING.buzzer]) assert.ok(findPin(w.to), w.to);
});

test("headers match a real Uno: 18 digital, 8 power, 6 analog, all on the board", () => {
  assert.equal(DIGITAL_PINS.length, 18);
  assert.equal(POWER_PINS.length, 8);
  assert.equal(ANALOG_PINS.length, 6);
  for (const p of [...DIGITAL_PINS, ...POWER_PINS, ...ANALOG_PINS]) {
    assert.ok(Math.abs(p.x) < BOARD.width / 2, `${p.id} at ${p.x}`);
  }
  // Pin 0 is at the right-hand end, pin 13 left of pin 8.
  assert.ok(findPin("D0").x > findPin("D7").x);
  assert.ok(findPin("D13").x < findPin("D8").x);
});

test("Morse timing follows the standard units", () => {
  const { symbols, length } = morseTimeline("ET", 100);
  // E = dot, T = dash: dot 0–100, letter gap 300, dash 400–700, then 700 before repeating.
  assert.deepEqual(
    symbols.map((s) => [s.kind, s.start, s.end]),
    [
      ["dot", 0, 100],
      ["dash", 400, 700],
    ],
  );
  assert.equal(length, 1400);
  assert.equal(morseTimeline("NETRA").symbols.length, 9);
});

/**
 * Where things sit on the NetraSense hardware, for the 3D exploded view.
 * Units are millimetres / 25, origin at the centre of the Uno, x to the right
 * (USB port on the left), z toward the viewer. On the real Uno the digital
 * header is the far edge and the power/analog header the near edge.
 *
 * Wiring matches arduino/ultrasonic_sensor.ino: TRIG on pin 9, ECHO on pin 10,
 * buzzer on pin 11.
 */

export interface HeaderPin {
  /** Unique id, used by the wiring. */
  id: string;
  /** What the silkscreen says. */
  label: string;
  x: number;
}

/** 2.54 mm header pitch. */
const PITCH = 0.1016;

export const BOARD = {
  width: 2.74,
  depth: 2.14,
  thickness: 0.065,
  pitch: PITCH,
  digitalZ: -0.98,
  powerZ: 0.98,
  chip: { x: 0.48, z: 0.5, length: 1.42 },
  /** Mounting holes, from the Uno's drawing. */
  holes: [
    [-0.81, 0.97],
    [-0.758, -0.958],
    [1.27, 0.766],
    [1.27, -0.35],
  ] as Array<[number, number]>,
} as const;

const row = (start: number, items: Array<[id: string, label: string]>): HeaderPin[] =>
  items.map(([id, label], i) => ({ id, label, x: +(start + i * PITCH).toFixed(4) }));

/** Digital header, left to right: a 10-pin block then an 8-pin block. */
export const DIGITAL_PINS: HeaderPin[] = [
  ...row(-0.62, [
    ["SCL", "SCL"],
    ["SDA", "SDA"],
    ["AREF", "AREF"],
    ["GND_D", "GND"],
    ["D13", "13"],
    ["D12", "12"],
    ["D11", "~11"],
    ["D10", "~10"],
    ["D9", "~9"],
    ["D8", "8"],
  ]),
  ...row(0.4544, [
    ["D7", "7"],
    ["D6", "~6"],
    ["D5", "~5"],
    ["D4", "4"],
    ["D3", "~3"],
    ["D2", "2"],
    ["D1", "TX 1"],
    ["D0", "RX 0"],
  ]),
];

export const POWER_PINS: HeaderPin[] = row(-0.36, [
  ["NC", ""],
  ["IOREF", "IOREF"],
  ["RESET", "RESET"],
  ["3V3", "3.3V"],
  ["5V", "5V"],
  ["GND_P1", "GND"],
  ["GND_P2", "GND"],
  ["VIN", "VIN"],
]);

export const ANALOG_PINS: HeaderPin[] = row(0.55, [
  ["A0", "A0"],
  ["A1", "A1"],
  ["A2", "A2"],
  ["A3", "A3"],
  ["A4", "A4"],
  ["A5", "A5"],
]);

/** HC-SR04's four pins, in its own coordinates (centre of the module). */
export const SENSOR_PINS: HeaderPin[] = row(-0.1524, [
  ["VCC", "Vcc"],
  ["TRIG", "Trig"],
  ["ECHO", "Echo"],
  ["GND", "Gnd"],
]);

export const headerPinX = (pin: HeaderPin) => pin.x;

export const findPin = (id: string): HeaderPin | undefined =>
  [...DIGITAL_PINS, ...POWER_PINS, ...ANALOG_PINS].find((p) => p.id === id);

export const isDigitalPin = (id: string) => DIGITAL_PINS.some((p) => p.id === id);

/** Every wire in the build: sensor pin (or buzzer lead) → Uno pin, and its colour. */
export const WIRING = {
  sensor: [
    { from: "VCC", to: "5V", color: 0xff4d5e },
    { from: "TRIG", to: "D9", color: 0xffb547 },
    { from: "ECHO", to: "D10", color: 0x5ee7ff },
    { from: "GND", to: "GND_P1", color: 0x6b7890 },
  ],
  buzzer: [
    { from: "+", to: "D11", color: 0xff4d5e },
    { from: "-", to: "GND_D", color: 0x4a5568 },
  ],
} as const;

// ── Morse (planned vibration module) ──

export const MORSE_WORD = "NETRA";

const MORSE: Record<string, string> = Object.fromEntries(
  (
    "A.- B-... C-.-. D-.. E. F..-. G--. H.... I.. J.--- K-.- L.-.. M-- N-. O--- P.--. " +
    "Q--.- R.-. S... T- U..- V...- W.-- X-..- Y-.-- Z--.."
  )
    .split(" ")
    .map((entry) => [entry[0]!, entry.slice(1)]),
);

export interface MorseSymbol {
  kind: "dot" | "dash";
  /** When it switches on and off, in ms from the start of the loop. */
  start: number;
  end: number;
  /** Last symbol of its letter. */
  letterEnd: boolean;
}

/**
 * Standard Morse timing: dot 1 unit, dash 3, 1 between symbols, 3 between
 * letters, 7 before the word repeats.
 */
export function morseTimeline(word: string, unitMs = 150) {
  const symbols: MorseSymbol[] = [];
  let t = 0;
  const letters = word
    .toUpperCase()
    .split("")
    .filter((c) => MORSE[c]);
  letters.forEach((letter, li) => {
    const code = MORSE[letter]!;
    [...code].forEach((c, ci) => {
      const units = c === "-" ? 3 : 1;
      const last = ci === code.length - 1;
      symbols.push({
        kind: c === "-" ? "dash" : "dot",
        start: t,
        end: t + units * unitMs,
        letterEnd: last,
      });
      t += units * unitMs + (last ? (li === letters.length - 1 ? 7 : 3) : 1) * unitMs;
    });
  });
  return { symbols, length: t };
}

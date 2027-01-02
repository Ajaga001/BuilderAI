import { test } from "node:test";
import assert from "node:assert/strict";
import { BAGS, POURS, bagCount, calculate, convertField, readField } from "./concrete.js";

const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected}, got ${actual}`);

const run = (pour, values, { system = "imperial", waste = "0" } = {}) =>
  calculate({ pour, system, values, waste });

const SLAB = { length: { ft: "10", in: "0" }, width: { ft: "10", in: "0" }, thickness: { in: "4" } };
const bag = (result, label) => result.bags.find((b) => b.label === label);

// ── Worked by hand. If one of these fails, the implementation is wrong. ──────

test("slab 10 ft x 10 ft x 4 in", () => {
  const { result } = run("slab", SLAB);
  near(result.before.ft3, 33.333, 0.0005);
  near(result.before.yd3, 1.2346, 0.00005);
});

test("slab 10 ft x 10 ft x 4 in, +10% waste", () => {
  const { result } = run("slab", SLAB, { waste: "10" });
  near(result.after.ft3, 36.667, 0.0005);
  near(result.after.yd3, 1.358, 0.00005);
});

test("strip footing 20 ft x 16 in x 8 in", () => {
  const { result } = run("footing", { length: { ft: "20" }, width: { in: "16" }, depth: { in: "8" } });
  near(result.before.ft3, 17.778, 0.0005);
  near(result.before.yd3, 0.6584, 0.00005);
});

test("wall 20 ft x 8 ft x 8 in", () => {
  const { result } = run("wall", { length: { ft: "20" }, height: { ft: "8" }, thickness: { in: "8" } });
  near(result.before.ft3, 106.67, 0.005);
  near(result.before.yd3, 3.9506, 0.00005);
});

test("round pier 12 in dia x 4 ft", () => {
  const { result } = run("pier", { diameter: { in: "12" }, height: { ft: "4" } });
  near(result.before.ft3, 3.1416, 0.00005);
  near(result.before.yd3, 0.1164, 0.00005);
});

test("metric slab 3 m x 3 m x 100 mm", () => {
  const values = { length: { m: "3" }, width: { m: "3" }, thickness: { mm: "100" } };
  const { result } = run("slab", values, { system: "metric" });
  near(result.before.m3, 0.9, 0.00005);
});

test("80 lb bags for the 10x10x4 slab", () => {
  const { result } = run("slab", SLAB, { waste: "10" });
  assert.equal(bag(result, "80 lb").before, 56);
  assert.equal(bag(result, "80 lb").after, 62); // 36.667 / 0.60 = 61.1
});

// ── Bags ─────────────────────────────────────────────────────────────────────

test("an exact fit never gains a bag from decimal error", () => {
  assert.equal(bagCount(4.2, 0.6), 7);
  for (const b of BAGS) {
    for (let n = 1; n <= 2000; n++) {
      assert.equal(bagCount(Number((n * b.yield).toFixed(6)), b.yield), n, `${n} x ${b.label}`);
    }
  }
});

test("anything over an exact fit rounds up", () => {
  assert.equal(bagCount(4.201, 0.6), 8);
  assert.equal(bagCount(0.001, 0.6), 1);
  assert.equal(bagCount(0, 0.6), 0);
});

test("kg bags use cubic metres, lb bags use cubic feet, in either system", () => {
  const values = { length: { m: "3" }, width: { m: "3" }, thickness: { mm: "100" } };
  const { result } = run("slab", values, { system: "metric" });
  assert.equal(bag(result, "30 kg").before, 68); // 0.9 / 0.0133 = 67.7
  assert.equal(bag(result, "25 kg").before, 82); // 0.9 / 0.0111 = 81.1
  assert.equal(bag(result, "80 lb").before, 53); // 0.9 x 35.3147 / 0.60 = 52.97
});

// ── Validation ───────────────────────────────────────────────────────────────

test("blank, negative, zero and non-numeric sizes are refused", () => {
  const error = (values) => run("slab", { ...SLAB, ...values }).errors;
  assert.equal(error({ length: { ft: "", in: " " } }).length.error, "Length can't be blank");
  assert.equal(error({ length: undefined }).length.error, "Length can't be blank");
  assert.equal(error({ thickness: { in: "-4" } }).thickness.error, "Thickness can't be negative");
  assert.equal(error({ length: { ft: "10", in: "-1" } }).length.error, "Length can't be negative");
  assert.equal(error({ width: { ft: "0", in: "0" } }).width.error, "Width must be greater than zero");
  for (const typed of ["abc", "4in", "1e3", "3,5", "."]) {
    assert.match(error({ thickness: { in: typed } }).thickness.error, /must be a number/);
  }
});

test("pier diameter must be greater than zero", () => {
  const { errors, result } = run("pier", { diameter: { in: "0" }, height: { ft: "4" } });
  assert.equal(errors.diameter.error, "Diameter must be greater than zero");
  assert.equal(result, null);
});

test("waste must be between 0 and 100", () => {
  const waste = (w) => run("slab", SLAB, { waste: w });
  assert.equal(waste("").errors.waste.error, "Waste can't be blank");
  assert.equal(waste("-1").errors.waste.error, "Waste can't be negative");
  assert.equal(waste("101").errors.waste.error, "Waste can't be more than 100%");
  assert.equal(waste("101").result, null);
  assert.ok(waste("0").result);
  assert.ok(waste("100").result);
});

test("half of a feet + inches pair may be left empty", () => {
  const length = POURS.slab.fields[0];
  assert.equal(readField(length, { ft: "10", in: "" }, "imperial").value, 10);
  near(readField(length, { ft: "", in: "18" }, "imperial").value, 1.5, 1e-12);
});

// ── Switching units ──────────────────────────────────────────────────────────

test("typed sizes convert between systems", () => {
  const [length, , thickness] = POURS.slab.fields;
  assert.deepEqual(convertField(length, { ft: "10", in: "0" }, "imperial"), { m: "3.048" });
  assert.deepEqual(convertField(thickness, { in: "4" }, "imperial"), { mm: "101.6" });
  assert.deepEqual(convertField(length, { m: "3" }, "metric"), { ft: "9", in: "10.11" });
  assert.deepEqual(convertField(length, { m: "3.048" }, "metric"), { ft: "10", in: "0" });
  assert.deepEqual(convertField(length, {}, "imperial"), {});
});

// ── Formula ──────────────────────────────────────────────────────────────────

test("the formula shows the substituted numbers", () => {
  const text = (pour, values, options) => run(pour, values, options).result.formula.map((l) => l.text);
  assert.deepEqual(text("slab", SLAB, { waste: "10" }), [
    "10.00 ft x 10.00 ft x 0.333 ft = 33.333 ft^3",
    "33.333 ft^3 x 1.10 = 36.667 ft^3",
    "36.667 ft^3 / 27 = 1.358 yd^3",
  ]);
  assert.equal(
    text("pier", { diameter: { in: "12" }, height: { ft: "4" } })[0],
    "3.1416 x (1.000 ft / 2)^2 x 4.00 ft = 3.142 ft^3"
  );
});

// Concrete volume maths. Pure functions, no React and no imports, so the tests can
// load this file directly.
//
// Imperial work is done in feet and cubic feet, metric work in metres and cubic metres.

export const FT3_PER_YD3 = 27;
export const FT3_PER_M3 = 35.3147;
const MM_PER_IN = 25.4;

// `long` fields are feet + inches (or metres). `short` fields are inches (or mm).
export const POURS = {
  slab: {
    label: "Slab",
    fields: [
      { key: "length", label: "Length", size: "long" },
      { key: "width", label: "Width", size: "long" },
      { key: "thickness", label: "Thickness", size: "short" },
    ],
  },
  footing: {
    label: "Strip footing",
    fields: [
      { key: "length", label: "Length", size: "long" },
      { key: "width", label: "Width", size: "long" },
      { key: "depth", label: "Depth", size: "short" },
    ],
  },
  wall: {
    label: "Wall",
    fields: [
      { key: "length", label: "Length", size: "long" },
      { key: "height", label: "Height", size: "long" },
      { key: "thickness", label: "Thickness", size: "short" },
    ],
  },
  pier: {
    label: "Round pier",
    fields: [
      { key: "diameter", label: "Diameter", size: "short" },
      { key: "height", label: "Height", size: "long" },
    ],
  },
};

// Typical premix yields. They vary by brand.
export const BAGS = [
  { label: "80 lb", yield: 0.6, unit: "ft3" },
  { label: "60 lb", yield: 0.45, unit: "ft3" },
  { label: "40 lb", yield: 0.3, unit: "ft3" },
  { label: "30 kg", yield: 0.0133, unit: "m3" },
  { label: "25 kg", yield: 0.0111, unit: "m3" },
];

// ── Volume ───────────────────────────────────────────────────────────────────

// dims are all in feet, or all in metres. The answer is in the matching cubic unit.
export function pourVolume(pour, dims) {
  if (pour === "pier") return Math.PI * (dims.diameter / 2) ** 2 * dims.height;
  return POURS[pour].fields.reduce((volume, f) => volume * dims[f.key], 1);
}

export const addWaste = (volume, pct) => volume * (1 + pct / 100);

// Express a volume in every unit the sheet shows.
export function toVolumes(volume, system) {
  const ft3 = system === "metric" ? volume * FT3_PER_M3 : volume;
  const m3 = system === "metric" ? volume : volume / FT3_PER_M3;
  return { ft3, m3, yd3: ft3 / FT3_PER_YD3 };
}

// Always rounds up. The tolerance stops decimal error from adding a bag to an exact
// fit: 4.2 / 0.6 is 7.000000000000001 in floating point, and that needs 7 bags, not 8.
export function bagCount(volume, bagYield) {
  return volume > 0 ? Math.max(1, Math.ceil(volume / bagYield - 1e-9)) : 0;
}

// ── Inputs ───────────────────────────────────────────────────────────────────
// A field's raw value holds the strings as typed: { ft, in } or { in } in imperial,
// { m } or { mm } in metric.

export function partsFor(field, system) {
  if (field.size === "long") return system === "metric" ? ["m"] : ["ft", "in"];
  return system === "metric" ? ["mm"] : ["in"];
}

const PER_BASE_UNIT = { ft: 1, in: 12, m: 1, mm: 1000 };

const isBlank = (s) => s == null || String(s).trim() === "";
const parseNumber = (s) => (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(String(s).trim()) ? Number(s) : NaN);

// Returns { value } in feet or metres, or { error, blank }.
export function readField(field, raw, system) {
  const typed = partsFor(field, system).filter((p) => !isBlank(raw?.[p]));
  if (typed.length === 0) return { error: `${field.label} can't be blank`, blank: true };

  const numbers = typed.map((p) => parseNumber(raw[p]));
  if (numbers.some((n) => !Number.isFinite(n))) {
    return { error: `${field.label} must be a number, like 4 or 3.5` };
  }
  if (numbers.some((n) => n < 0)) return { error: `${field.label} can't be negative` };

  const value = typed.reduce((sum, p, i) => sum + numbers[i] / PER_BASE_UNIT[p], 0);
  if (value === 0) return { error: `${field.label} must be greater than zero` };
  return { value };
}

export function readWaste(raw) {
  if (isBlank(raw)) return { error: "Waste can't be blank", blank: true };
  const value = parseNumber(raw);
  if (!Number.isFinite(value)) return { error: "Waste must be a number, like 10" };
  if (value < 0) return { error: "Waste can't be negative" };
  if (value > 100) return { error: "Waste can't be more than 100%" };
  return { value };
}

const tidy = (n, places) => String(Number(n.toFixed(places)));

// Re-express a typed value in the other system. Anything that isn't a valid size yet
// has no meaningful conversion, so it comes back empty.
export function convertField(field, raw, from) {
  const { value } = readField(field, raw, from);
  if (value === undefined) return {};
  if (from === "imperial") {
    const mm = value * 12 * MM_PER_IN;
    return field.size === "long" ? { m: tidy(mm / 1000, 4) } : { mm: tidy(mm, 2) };
  }
  const inches = Number(((value * 1000) / MM_PER_IN).toFixed(3));
  if (field.size === "short") return { in: String(inches) };
  const ft = Math.floor(inches / 12);
  return { ft: String(ft), in: tidy(inches - ft * 12, 3) };
}

// ── Everything together ──────────────────────────────────────────────────────

// Returns { errors, result }. `result` is null until every input is valid.
export function calculate({ pour, system, values, waste }) {
  const errors = {};
  const dims = {};
  for (const field of POURS[pour].fields) {
    const read = readField(field, values[field.key], system);
    if (read.error) errors[field.key] = read;
    else dims[field.key] = read.value;
  }
  const wasteRead = readWaste(waste);
  if (wasteRead.error) errors.waste = wasteRead;
  if (Object.keys(errors).length > 0) return { errors, result: null };

  const volume = pourVolume(pour, dims);
  const before = toVolumes(volume, system);
  const after = toVolumes(addWaste(volume, wasteRead.value), system);
  return {
    errors,
    result: {
      dims,
      wastePct: wasteRead.value,
      before,
      after,
      bags: BAGS.map((bag) => ({
        ...bag,
        before: bagCount(before[bag.unit], bag.yield),
        after: bagCount(after[bag.unit], bag.yield),
      })),
      formula: formulaLines({ pour, system, dims, before, after, wastePct: wasteRead.value }),
    },
  };
}

// ── Formula text ─────────────────────────────────────────────────────────────

// Two decimals for long sizes, or three when two would hide part of the number.
function sizeText(value, size) {
  const exact = Math.abs(value - Number(value.toFixed(2))) < 1e-9;
  return value.toFixed(size === "long" && exact ? 2 : 3);
}

export function formulaLines({ pour, system, dims, before, after, wastePct }) {
  const unit = system === "metric" ? "m" : "ft";
  const key = system === "metric" ? "m3" : "ft3";
  const cubic = (v) => `${v[key].toFixed(3)} ${unit}^3`;
  const size = (f) => `${sizeText(dims[f.key], f.size)} ${unit}`;

  const fields = POURS[pour].fields;
  const sizes =
    pour === "pier"
      ? `3.1416 x (${size(fields[0])} / 2)^2 x ${size(fields[1])}`
      : fields.map(size).join(" x ");

  const factor = 1 + wastePct / 100;
  const factorText = factor.toFixed(Math.abs(factor - Number(factor.toFixed(2))) < 1e-9 ? 2 : 4);

  return [
    { label: "Volume", text: `${sizes} = ${cubic(before)}` },
    { label: "With waste", text: `${cubic(before)} x ${factorText} = ${cubic(after)}` },
    system === "metric"
      ? {
          label: "In cubic yards",
          text: `${cubic(after)} x ${FT3_PER_M3} / ${FT3_PER_YD3} = ${after.yd3.toFixed(3)} yd^3`,
        }
      : { label: "In cubic yards", text: `${cubic(after)} / ${FT3_PER_YD3} = ${after.yd3.toFixed(3)} yd^3` },
  ];
}

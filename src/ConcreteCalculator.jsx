import { useState } from "react";
// BuilderAI.jsx also imports this file. That's safe as long as these are only used
// while rendering, never at the top level of this module.
import { C, FONT, Btn, Rule, Ticks, useNarrow } from "./BuilderAI.jsx";
import { POURS, calculate, convertField, partsFor } from "./concrete.js";

const UNIT_NAMES = { ft: "feet", in: "inches", m: "metres", mm: "millimetres" };
const UNIT_SIGNS = { ft: "ft", in: "in", m: "m", mm: "mm", "%": "%" };
const ALL_FIELDS = Object.fromEntries(Object.values(POURS).flatMap((p) => p.fields).map((f) => [f.key, f]));

const Caption = ({ children, style }) => (
  <p
    style={{
      fontFamily: FONT.head,
      fontSize: 12.5,
      letterSpacing: "0.16em",
      textTransform: "uppercase",
      color: C.lineDim,
      margin: "0 0 6px",
      ...style,
    }}
  >
    {children}
  </p>
);

const Choice = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label}>
    <Caption>{label}</Caption>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {options.map(([key, text]) => (
        <Btn
          key={key}
          kind={key === value ? "primary" : "ghost"}
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          style={{ padding: "10px 16px", fontSize: 14.5 }}
        >
          {text}
        </Btn>
      ))}
    </div>
  </div>
);

// One labelled measurement: a single box, or a feet + inches pair.
const Measure = ({ id, label, parts, raw, error, onChange, onLeave }) => (
  <div
    role="group"
    aria-label={label}
    onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onLeave()}
  >
    <Caption>{label}</Caption>
    <div style={{ display: "flex", gap: 8 }}>
      {parts.map((part) => (
        <label
          key={part}
          style={{
            flex: 1,
            minWidth: 0,
            position: "relative",
            border: `1px solid ${error ? C.orange : C.panelEdge}`,
            background: C.paperDeep,
          }}
        >
          <input
            className="num"
            inputMode="decimal"
            autoComplete="off"
            aria-label={UNIT_NAMES[part] ? `${label}, ${UNIT_NAMES[part]}` : `${label}, percent`}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            value={raw?.[part] ?? ""}
            onChange={(e) => onChange(part, e.target.value)}
            style={{
              display: "block",
              width: "100%",
              background: "transparent",
              border: "none",
              borderRadius: 0,
              color: C.line,
              fontSize: 17, // under 16 makes iOS zoom the page on focus
              padding: "12px 42px 12px 12px",
            }}
          />
          <span className="num" aria-hidden="true" style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", fontSize: 13, color: C.lineDim }}>
            {UNIT_SIGNS[part]}
          </span>
        </label>
      ))}
    </div>
    {error && (
      <p id={`${id}-error`} role="alert" style={{ color: C.orange, fontSize: 13.5, margin: "6px 0 0", lineHeight: 1.4 }}>
        {error}
      </p>
    )}
  </div>
);

const VolumeBlock = ({ label, volumes, strong }) => (
  <div style={{ padding: "16px 18px", border: `1px solid ${strong ? C.yellow : C.panelEdge}` }}>
    <Caption>{label}</Caption>
    <p className="num" style={{ fontSize: strong ? 30 : 24, fontWeight: 600, margin: 0, color: strong ? C.yellow : C.line }}>
      {volumes.yd3.toFixed(3)} yd³
    </p>
    <p className="num" style={{ fontSize: strong ? 20 : 17, margin: "4px 0 0" }}>{volumes.m3.toFixed(3)} m³</p>
  </div>
);

const BagTable = ({ bags }) => {
  const head = {
    fontFamily: FONT.head,
    fontSize: 12.5,
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: C.lineDim,
    fontWeight: 600,
    padding: "0 8px 8px",
    borderBottom: `1px solid ${C.panelEdge}`,
    verticalAlign: "bottom",
  };
  const cell = { padding: "10px 8px", borderBottom: `1px solid ${C.panelEdge}55`, fontSize: 15, textAlign: "right" };
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <th scope="col" style={{ ...head, textAlign: "left" }}>Bag size</th>
          <th scope="col" style={{ ...head, textAlign: "right" }}>Before waste</th>
          <th scope="col" style={{ ...head, textAlign: "right" }}>With waste</th>
        </tr>
      </thead>
      <tbody>
        {bags.map((b) => (
          <tr key={b.label}>
            <th scope="row" className="num" style={{ ...cell, textAlign: "left", fontWeight: 400 }}>
              <span style={{ display: "inline-block", marginRight: 14 }}>{b.label}</span>
              <span style={{ display: "inline-block", fontSize: 12, color: C.lineDim }}>
                {b.unit === "ft3" ? `${b.yield.toFixed(2)} ft³ each` : `${b.yield} m³ each`}
              </span>
            </th>
            <td className="num" style={{ ...cell, color: C.lineDim }}>{b.before.toLocaleString("en-CA")}</td>
            <td className="num" style={{ ...cell, fontSize: 19, fontWeight: 600, color: C.yellow }}>
              {b.after.toLocaleString("en-CA")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

// "10 ft 6 in", "100 mm" — the size as typed, so a printed sheet records its inputs.
const typedSize = (field, raw, system) =>
  partsFor(field, system)
    .filter((part) => raw?.[part]?.trim())
    .map((part) => `${raw[part].trim()} ${part}`)
    .join(" ");

const ResultSheet = ({ pour, system, values, result, narrow }) => {
  const facts = [
    ...POURS[pour].fields.map((f) => [f.label, typedSize(f, values[f.key], system)]),
    ["Waste", `${result.wastePct}%`],
  ];
  return (
    <div className="sheet">
      <div className="no-print"><Rule label="03 — Result" /></div>
      <div style={{ position: "relative", border: `1px solid ${C.panelEdge}`, padding: narrow ? "18px 14px" : "22px 24px" }}>
        <Ticks />
        <p style={{ fontFamily: FONT.head, fontSize: 28, letterSpacing: "0.04em", margin: "0 0 10px", lineHeight: 1.15 }}>
          Concrete — {POURS[pour].label}
        </p>
        <div style={{ display: "flex", gap: "12px 26px", flexWrap: "wrap", marginBottom: 20 }}>
          {facts.map(([k, v]) => (
            <div key={k}>
              <Caption style={{ fontSize: 11.5, margin: "0 0 2px" }}>{k}</Caption>
              <p className="num" style={{ fontSize: 15, margin: 0 }}>{v}</p>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 12 }}>
          <VolumeBlock label="Before waste" volumes={result.before} />
          <VolumeBlock label={`With ${result.wastePct}% waste`} volumes={result.after} strong />
        </div>

        <Rule label="Check it by hand" />
        {result.formula.map((line) => (
          <div key={line.label} style={{ marginBottom: 12 }}>
            <Caption style={{ fontSize: 11.5, margin: "0 0 2px" }}>{line.label}</Caption>
            <p className="num" style={{ fontSize: narrow ? 13.5 : 15, margin: 0, lineHeight: 1.5, overflowWrap: "anywhere" }}>
              {line.text}
            </p>
          </div>
        ))}

        <Rule label="Premix bags" />
        <BagTable bags={result.bags} />
        <p
          style={{
            borderLeft: `3px solid ${C.orange}`,
            paddingLeft: 12,
            fontSize: 14,
            lineHeight: 1.55,
            margin: "18px 0 0",
          }}
        >
          Bag yields vary by brand. These counts use typical yields, so check the yield printed on your bag before you buy.
        </p>
      </div>
      <div className="no-print" style={{ marginTop: 22 }}>
        <Btn onClick={() => window.print()}>Print / save PDF</Btn>
      </div>
    </div>
  );
};

export default function ConcreteCalculator() {
  const narrow = useNarrow(720);
  const [pour, setPour] = useState("slab");
  const [system, setSystem] = useState("imperial");
  const [values, setValues] = useState({});
  const [waste, setWaste] = useState("10");
  // Fields the user has been in and left. A blank box isn't an error until then.
  const [visited, setVisited] = useState({});

  const { errors, result } = calculate({ pour, system, values, waste });
  const messageFor = (key) => {
    const problem = errors[key];
    return problem && (!problem.blank || visited[key]) ? problem.error : null;
  };
  const visit = (key) => setVisited((v) => ({ ...v, [key]: true }));

  // Each value remembers how it was typed in the other system, so switching there and
  // back restores it exactly instead of drifting. Editing it drops that memory.
  const switchSystem = (next) => {
    if (next === system) return;
    setValues((all) =>
      Object.fromEntries(
        Object.entries(all).map(([key, { other, ...typed }]) => [
          key,
          { ...(other ?? convertField(ALL_FIELDS[key], typed, system)), other: typed },
        ])
      )
    );
    setSystem(next);
  };

  const edit = (key, part, text) =>
    setValues((all) => {
      const { other, ...typed } = all[key] ?? {};
      return { ...all, [key]: { ...typed, [part]: text } };
    });

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "22px 20px 70px" }}>
      <div className="no-print">
        <Rule label="01 — Pour" />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "18px 40px" }}>
          <Choice
            label="Pour type"
            options={Object.entries(POURS).map(([key, p]) => [key, p.label])}
            value={pour}
            onChange={setPour}
          />
          <Choice
            label="Units"
            options={[["imperial", "Imperial"], ["metric", "Metric"]]}
            value={system}
            onChange={switchSystem}
          />
        </div>

        <Rule label="02 — Sizes" />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: narrow ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))",
            gap: "18px 24px",
            alignItems: "start",
          }}
        >
          {POURS[pour].fields.map((f) => (
            <Measure
              key={f.key}
              id={`concrete-${f.key}`}
              label={f.label}
              parts={partsFor(f, system)}
              raw={values[f.key]}
              error={messageFor(f.key)}
              onChange={(part, text) => edit(f.key, part, text)}
              onLeave={() => visit(f.key)}
            />
          ))}
          <Measure
            id="concrete-waste"
            label="Waste allowance"
            parts={["%"]}
            raw={{ "%": waste }}
            error={messageFor("waste")}
            onChange={(_, text) => setWaste(text)}
            onLeave={() => visit("waste")}
          />
        </div>
        {!result && (
          <p style={{ color: C.lineDim, fontSize: 14.5, margin: "24px 0 0" }}>
            Fill in every size to see the volume and bag counts.
          </p>
        )}
      </div>

      {result && <ResultSheet pour={pour} system={system} values={values} result={result} narrow={narrow} />}
    </div>
  );
}

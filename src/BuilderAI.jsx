import { useState, useRef, useEffect, Fragment } from "react";
import ConcreteCalculator from "./ConcreteCalculator.jsx";

// ═══════════════════════════════════════════════════════════════════════════════
// DESIGN TOKENS — blueprint paper, job-site safety colours
// ═══════════════════════════════════════════════════════════════════════════════
export const C = {
  paper: "#0A2540",       // blueprint blue
  paperDeep: "#071A2C",
  panel: "#0E3052",
  panelEdge: "#1B4A74",
  line: "#E8F1F8",        // white linework
  lineDim: "#8FB3CC",
  lineFaint: "#4E7A9B",
  yellow: "#FFD24A",      // safety yellow
  orange: "#FF7A1A",      // hi-vis orange
  green: "#4ADE80",
};

export const FONT = {
  // Condensed industrial for headings, true mono for every number on screen.
  head: "'Barlow Condensed', 'Arial Narrow', sans-serif",
  body: "'Barlow', system-ui, sans-serif",
  mono: "'IBM Plex Mono', ui-monospace, Menlo, monospace",
};

const GlobalStyles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Barlow:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap');

    *, *::before, *::after { box-sizing: border-box; }
    html, body, #root { margin: 0; padding: 0; min-height: 100%; }
    body {
      background: ${C.paper};
      color: ${C.line};
      font-family: ${FONT.body};
      -webkit-font-smoothing: antialiased;
    }
    /* Faint blueprint grid: 10px minor, 50px major */
    .grid-bg {
      background-color: ${C.paper};
      background-image:
        linear-gradient(${C.lineFaint}14 1px, transparent 1px),
        linear-gradient(90deg, ${C.lineFaint}14 1px, transparent 1px),
        linear-gradient(${C.lineFaint}22 1px, transparent 1px),
        linear-gradient(90deg, ${C.lineFaint}22 1px, transparent 1px);
      background-size: 10px 10px, 10px 10px, 50px 50px, 50px 50px;
    }
    .num { font-family: ${FONT.mono}; font-variant-numeric: tabular-nums; }
    button { font-family: inherit; }
    button:focus-visible, input:focus-visible, [tabindex]:focus-visible {
      outline: 2px solid ${C.yellow};
      outline-offset: 2px;
    }
    @keyframes sweep { from { transform: translateX(-100%); } to { transform: translateX(400%); } }

    @media print {
      .no-print { display: none !important; }
      body, .grid-bg { background: #fff !important; color: #000 !important; }
      .sheet { border-color: #000 !important; }
      .sheet * { color: #000 !important; }
      table { page-break-inside: auto; }
      tr { page-break-inside: avoid; }
    }
  `}</style>
);

// ═══════════════════════════════════════════════════════════════════════════════
// ANALYSIS — the browser only resizes images and posts them to /api/analyze.
// The Anthropic key, prompt and model all live on the server.
// ═══════════════════════════════════════════════════════════════════════════════
const MAX_IMAGE_DIM = 1568; // Claude downscales anything bigger anyway
const REQUEST_TIMEOUT_MS = 120_000;

function downscaleToBase64(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const longest = Math.max(img.width, img.height);
      const scale = longest > MAX_IMAGE_DIM ? MAX_IMAGE_DIM / longest : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve({ base64: canvas.toDataURL("image/jpeg", 0.85).split(",")[1], mimeType: "image/jpeg" });
    };
    img.onerror = () => reject(new Error("Could not read that image file"));
    img.src = dataUrl;
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error("Failed to read that file"));
    reader.readAsDataURL(file);
  });
}

async function analyzeBuilderProject({ sitePhotoDataUrl, blueprintDataUrl, onProgress }) {
  onProgress?.(10);
  const site = sitePhotoDataUrl ? await downscaleToBase64(sitePhotoDataUrl) : null;
  const blueprint = blueprintDataUrl ? await downscaleToBase64(blueprintDataUrl) : null;
  onProgress?.(30);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site, blueprint }),
      signal: controller.signal,
    });
  } catch (err) {
    throw new Error(
      err.name === "AbortError"
        ? "The analysis took too long and was cancelled. Try again."
        : "Couldn't reach the server. Check your connection and try again."
    );
  } finally {
    clearTimeout(timer);
  }
  onProgress?.(90);

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data?.error ||
        (response.status === 413 ? "Upload is too large." : `Server error (${response.status}). Try again.`)
    );
  }
  if (!data?.result) throw new Error("The server returned an empty result. Try again.");
  onProgress?.(100);
  return data.result;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED BITS
// ═══════════════════════════════════════════════════════════════════════════════
export const Rule = ({ label }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "28px 0 14px" }}>
    <span
      style={{
        fontFamily: FONT.head,
        fontSize: 15,
        letterSpacing: "0.18em",
        textTransform: "uppercase",
        color: C.lineDim,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
    <span style={{ flex: 1, height: 1, background: C.panelEdge }} />
  </div>
);

export const Btn = ({ kind = "primary", children, style, ...props }) => {
  const kinds = {
    primary: { background: C.yellow, color: C.paperDeep, border: `1px solid ${C.yellow}` },
    hazard: { background: C.orange, color: "#180A00", border: `1px solid ${C.orange}` },
    ghost: { background: "transparent", color: C.line, border: `1px solid ${C.panelEdge}` },
  };
  const look = props.disabled
    ? { background: "transparent", color: C.lineDim, border: `1px dashed ${C.panelEdge}` }
    : kinds[kind];
  return (
    <button
      {...props}
      style={{
        ...look,
        fontFamily: FONT.head,
        fontSize: 16,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        fontWeight: 600,
        padding: "13px 22px",
        borderRadius: 2,
        cursor: props.disabled ? "not-allowed" : "pointer",
        transition: "filter .15s",
        ...style,
      }}
      onMouseEnter={(e) => !props.disabled && (e.currentTarget.style.filter = "brightness(1.12)")}
      onMouseLeave={(e) => (e.currentTarget.style.filter = "none")}
    >
      {children}
    </button>
  );
};

// Corner ticks — the drafting-sheet frame, used on the blueprint stage.
export const Ticks = () => (
  <>
    {[
      { top: -1, left: -1, borderTop: `2px solid ${C.yellow}`, borderLeft: `2px solid ${C.yellow}` },
      { top: -1, right: -1, borderTop: `2px solid ${C.yellow}`, borderRight: `2px solid ${C.yellow}` },
      { bottom: -1, left: -1, borderBottom: `2px solid ${C.yellow}`, borderLeft: `2px solid ${C.yellow}` },
      { bottom: -1, right: -1, borderBottom: `2px solid ${C.yellow}`, borderRight: `2px solid ${C.yellow}` },
    ].map((pos, i) => (
      <span key={i} style={{ position: "absolute", width: 16, height: 16, pointerEvents: "none", ...pos }} />
    ))}
  </>
);

// ═══════════════════════════════════════════════════════════════════════════════
// HEADER
// ═══════════════════════════════════════════════════════════════════════════════
const VIEWS = [["takeoff", "Blueprint takeoff"], ["concrete", "Concrete calculator"]];

const Header = ({ view, onView, onReset, showReset }) => {
  const narrow = useNarrow(720);
  return (
    <header
      className="no-print"
      style={{
        borderBottom: `1px solid ${C.panelEdge}`,
        padding: "14px 20px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: narrow ? "10px 16px" : 16,
        background: `${C.paperDeep}D9`,
        position: "sticky",
        top: 0,
        zIndex: 20,
        backdropFilter: "blur(6px)",
      }}
    >
      <span style={{ fontFamily: FONT.head, fontSize: 25, fontWeight: 700, letterSpacing: "0.07em" }}>
        BUILDER<span style={{ color: C.yellow }}>AI</span>
      </span>
      {/* On a phone the tabs take their own row under the logo and reset button. */}
      <nav
        aria-label="Tools"
        style={{ display: "flex", gap: 8, ...(narrow ? { order: 1, flexBasis: "100%" } : { marginLeft: "auto" }) }}
      >
        {VIEWS.map(([key, label]) => (
          <Btn
            key={key}
            kind="ghost"
            aria-current={view === key ? "page" : undefined}
            onClick={() => onView(key)}
            style={{
              padding: narrow ? "10px 6px" : "8px 14px",
              fontSize: 13,
              ...(narrow && { flex: 1, letterSpacing: "0.05em" }),
              ...(view === key && { color: C.yellow, border: `1px solid ${C.yellow}` }),
            }}
          >
            {label}
          </Btn>
        ))}
      </nav>
      {showReset && (
        <Btn kind="ghost" onClick={onReset} style={{ padding: "8px 14px", fontSize: 13 }}>
          New takeoff
        </Btn>
      )}
    </header>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// CAPTURE — blueprint is required and shown large; site photo is optional
// ═══════════════════════════════════════════════════════════════════════════════
const CaptureStage = ({ active, onAnalyzed }) => {
  const [blueprintUrl, setBlueprintUrl] = useState(null);
  const [blueprintName, setBlueprintName] = useState("");
  const [siteUrl, setSiteUrl] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [fileError, setFileError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    setCameraError(null);
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((stream) => {
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch((err) =>
        setCameraError(
          err?.name === "NotAllowedError"
            ? "Camera permission was denied. Allow it in your browser, or skip the site photo."
            : "No camera available on this device. You can skip the site photo."
        )
      );
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [cameraOpen]);

  useEffect(() => stopCamera, []);

  // Don't leave the camera running behind the other tab.
  useEffect(() => {
    if (!active) setCameraOpen(false);
  }, [active]);

  const takeShot = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    setSiteUrl(canvas.toDataURL("image/jpeg", 0.9));
    stopCamera();
    setCameraOpen(false);
  };

  const acceptBlueprint = async (file) => {
    if (!file) return;
    setFileError("");
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      setFileError("PDFs aren't supported. Export or screenshot the plan page as a JPG or PNG first.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      setFileError("That file isn't an image. Upload a JPG, PNG or WebP of the plan sheet.");
      return;
    }
    try {
      setBlueprintUrl(await fileToDataUrl(file));
      setBlueprintName(file.name);
    } catch {
      setFileError("Couldn't read that file. Try another image.");
    }
  };

  const run = async () => {
    setBusy(true);
    setError("");
    setProgress(0);
    try {
      const result = await analyzeBuilderProject({
        sitePhotoDataUrl: siteUrl,
        blueprintDataUrl: blueprintUrl,
        onProgress: setProgress,
      });
      onAnalyzed(result, blueprintUrl);
    } catch (err) {
      setError(err.message || "Analysis failed.");
      setBusy(false);
    }
  };

  if (busy) return <Analyzing progress={progress} />;

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "22px 20px 70px" }}>
      <Rule label="01 — Plan sheet" />

      {/* Blueprint stage: the main event, as large as the viewport allows */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          acceptBlueprint(e.dataTransfer.files?.[0]);
        }}
        onClick={() => !blueprintUrl && fileRef.current?.click()}
        style={{
          position: "relative",
          border: `1px ${blueprintUrl ? "solid" : "dashed"} ${dragging ? C.yellow : C.panelEdge}`,
          background: dragging ? `${C.yellow}0D` : `${C.paperDeep}99`,
          minHeight: "min(62vh, 560px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: blueprintUrl ? "default" : "pointer",
          padding: blueprintUrl ? 10 : 30,
        }}
      >
        <Ticks />
        {blueprintUrl ? (
          <img
            src={blueprintUrl}
            alt="Uploaded plan sheet"
            style={{ maxWidth: "100%", maxHeight: "min(60vh, 540px)", objectFit: "contain", display: "block" }}
          />
        ) : (
          <div style={{ textAlign: "center", maxWidth: 440 }}>
            <p style={{ fontFamily: FONT.head, fontSize: 27, letterSpacing: "0.08em", margin: "0 0 8px" }}>
              DROP THE PLAN SHEET
            </p>
            <p style={{ color: C.lineDim, fontSize: 14.5, lineHeight: 1.6, margin: "0 0 18px" }}>
              A photo or scan of one page — floor plan, foundation plan, elevation or section.
              JPG, PNG or WebP.
            </p>
            <Btn kind="primary" onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}>
              Choose file
            </Btn>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          style={{ display: "none" }}
          onChange={(e) => acceptBlueprint(e.target.files?.[0])}
        />
      </div>

      {blueprintUrl && (
        <div
          className="no-print"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, marginTop: 10, flexWrap: "wrap" }}
        >
          <span className="num" style={{ fontSize: 12, color: C.lineDim, wordBreak: "break-all" }}>
            {blueprintName}
          </span>
          <Btn
            kind="ghost"
            style={{ padding: "7px 13px", fontSize: 13 }}
            onClick={() => {
              setBlueprintUrl(null);
              setBlueprintName("");
              if (fileRef.current) fileRef.current.value = "";
            }}
          >
            Replace
          </Btn>
        </div>
      )}

      {fileError && (
        <p style={{ color: C.orange, fontSize: 14, marginTop: 12, borderLeft: `3px solid ${C.orange}`, paddingLeft: 12 }}>
          {fileError}
        </p>
      )}

      <Rule label="02 — Site photo (optional)" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
        <div
          style={{
            border: `1px solid ${C.panelEdge}`,
            background: `${C.paperDeep}99`,
            minHeight: 190,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {siteUrl ? (
            <img src={siteUrl} alt="Captured site" style={{ width: "100%", height: 230, objectFit: "cover" }} />
          ) : cameraOpen ? (
            <video ref={videoRef} playsInline muted style={{ width: "100%", height: 230, objectFit: "cover" }} />
          ) : (
            <p style={{ color: C.lineDim, fontSize: 14, textAlign: "center", padding: 20, margin: 0 }}>
              Add a photo of the site so the estimate can account for what's already built.
            </p>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10, justifyContent: "center" }}>
          {siteUrl ? (
            <Btn kind="ghost" onClick={() => { setSiteUrl(null); setCameraOpen(true); }}>
              Retake photo
            </Btn>
          ) : cameraOpen ? (
            <>
              <Btn kind="hazard" onClick={takeShot}>Capture</Btn>
              <Btn kind="ghost" onClick={() => { stopCamera(); setCameraOpen(false); }}>Cancel</Btn>
            </>
          ) : (
            <Btn kind="ghost" onClick={() => setCameraOpen(true)}>Open camera</Btn>
          )}
          {cameraError && <p style={{ color: C.orange, fontSize: 13, margin: 0, lineHeight: 1.5 }}>{cameraError}</p>}
        </div>
      </div>
      <canvas ref={canvasRef} style={{ display: "none" }} />

      <Rule label="03 — Run takeoff" />

      {error && (
        <div
          style={{
            border: `1px solid ${C.orange}`,
            background: `${C.orange}14`,
            padding: "14px 16px",
            marginBottom: 16,
          }}
        >
          <p style={{ fontFamily: FONT.head, fontSize: 16, letterSpacing: "0.1em", color: C.orange, margin: "0 0 4px" }}>
            ANALYSIS FAILED
          </p>
          <p style={{ fontSize: 14.5, margin: 0, lineHeight: 1.5 }}>{error}</p>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <Btn kind="primary" disabled={!blueprintUrl} onClick={run} style={{ fontSize: 18, padding: "16px 34px" }}>
          Analyze plan
        </Btn>
        {!blueprintUrl && <span style={{ color: C.lineDim, fontSize: 14 }}>Add a plan sheet first.</span>}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// ANALYZING
// ═══════════════════════════════════════════════════════════════════════════════
const Analyzing = ({ progress }) => {
  const stages = ["Resizing images", "Uploading to server", "Claude reading the sheet", "Building the takeoff"];
  const idx = Math.min(Math.floor((progress / 100) * stages.length), stages.length - 1);
  return (
    <div style={{ maxWidth: 560, margin: "0 auto", padding: "90px 20px", textAlign: "center" }}>
      <p style={{ fontFamily: FONT.head, fontSize: 30, letterSpacing: "0.1em", margin: "0 0 26px" }}>
        READING PLAN
      </p>
      <div style={{ height: 3, background: C.panelEdge, position: "relative", overflow: "hidden", marginBottom: 10 }}>
        <div style={{ height: "100%", width: `${progress}%`, background: C.yellow, transition: "width .4s ease" }} />
      </div>
      <p className="num" style={{ fontSize: 13, color: C.yellow, margin: "0 0 30px" }}>
        {String(Math.round(progress)).padStart(3, "0")}%
      </p>
      <div style={{ textAlign: "left", display: "inline-block" }}>
        {stages.map((s, i) => (
          <div key={s} style={{ display: "flex", gap: 12, alignItems: "center", padding: "6px 0", opacity: i <= idx ? 1 : 0.32 }}>
            <span className="num" style={{ color: i < idx ? C.green : i === idx ? C.yellow : C.lineDim, fontSize: 13 }}>
              {i < idx ? "[✓]" : i === idx ? "[»]" : "[ ]"}
            </span>
            <span style={{ fontSize: 15 }}>{s}</span>
          </div>
        ))}
      </div>
      <p style={{ color: C.lineDim, fontSize: 13.5, marginTop: 30 }}>
        A full sheet usually takes 20–40 seconds.
      </p>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
// RESULTS — laid out as a materials takeoff sheet
// ═══════════════════════════════════════════════════════════════════════════════
const money = (n) =>
  typeof n === "number" && isFinite(n) ? "$" + n.toLocaleString("en-CA", { maximumFractionDigits: 0 }) : "—";

const Th = ({ children, align = "left", width }) => (
  <th
    style={{
      textAlign: align,
      width,
      fontFamily: FONT.head,
      fontSize: 12.5,
      letterSpacing: "0.16em",
      textTransform: "uppercase",
      color: C.lineDim,
      fontWeight: 600,
      padding: "0 10px 8px",
      borderBottom: `1px solid ${C.panelEdge}`,
      whiteSpace: "nowrap",
    }}
  >
    {children}
  </th>
);

const Td = ({ children, align = "left", mono, dim, style }) => (
  <td
    className={mono ? "num" : undefined}
    style={{
      textAlign: align,
      padding: "10px",
      fontSize: 14,
      color: dim ? C.lineDim : C.line,
      borderBottom: `1px solid ${C.panelEdge}55`,
      verticalAlign: "top",
      ...style,
    }}
  >
    {children}
  </td>
);

// A takeoff where you can't see quantity and cost without scrolling sideways is
// useless on a phone, so narrow screens get stacked cards instead of a table.
export function useNarrow(px = 720) {
  const [narrow, setNarrow] = useState(
    typeof window !== "undefined" ? window.innerWidth < px : false
  );
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${px - 1}px)`);
    const on = (e) => setNarrow(e.matches);
    setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [px]);
  return narrow;
}

const CategoryHead = ({ children }) => (
  <p
    style={{
      fontFamily: FONT.head,
      fontSize: 13,
      letterSpacing: "0.16em",
      textTransform: "uppercase",
      color: C.yellow,
      margin: "20px 0 8px",
    }}
  >
    {children}
  </p>
);

const MaterialCards = ({ groups }) => (
  <div>
    {groups.map((g) => (
      <Fragment key={g.key}>
        <CategoryHead>{g.key}</CategoryHead>
        {g.items.map((m, i) => (
          <div
            key={g.key + i}
            style={{ border: `1px solid ${C.panelEdge}`, padding: "12px 14px", marginBottom: 8 }}
          >
            <p style={{ fontSize: 15, fontWeight: 600, margin: "0 0 2px" }}>{m.name}</p>
            {m.spec && (
              <p className="num" style={{ fontSize: 12.5, color: C.lineDim, margin: "0 0 10px" }}>{m.spec}</p>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: `1px solid ${C.panelEdge}55`, paddingTop: 8 }}>
              {[["Qty", m.quantity], ["Unit", m.unit_cost_estimate], ["Total", m.total_estimate]].map(([k, v]) => (
                <div key={k}>
                  <p style={{ fontFamily: FONT.head, fontSize: 10.5, letterSpacing: "0.16em", textTransform: "uppercase", color: C.lineDim, margin: 0 }}>{k}</p>
                  <p className="num" style={{ fontSize: 14, margin: "1px 0 0", fontWeight: k === "Total" ? 600 : 400 }}>{v || "—"}</p>
                </div>
              ))}
            </div>
            {m.note && (
              <p style={{ fontSize: 12.5, color: C.lineDim, lineHeight: 1.5, margin: "9px 0 0" }}>{m.note}</p>
            )}
          </div>
        ))}
      </Fragment>
    ))}
  </div>
);

const TakeoffTable = ({ materials }) => {
  const narrow = useNarrow();
  // Keep the model's category order rather than sorting — it groups trade by trade.
  const groups = [];
  for (const m of materials) {
    const key = m.category || "Other";
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, items: [] }));
    g.items.push(m);
  }

  if (narrow) return <MaterialCards groups={groups} />;

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
        <thead>
          <tr>
            <Th>Item</Th>
            <Th width="24%">Spec</Th>
            <Th align="right" width="15%">Qty</Th>
            <Th align="right" width="13%">Unit cost</Th>
            <Th align="right" width="13%">Total</Th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g.key}>
              <tr>
                <td
                  colSpan={5}
                  style={{
                    fontFamily: FONT.head,
                    fontSize: 13,
                    letterSpacing: "0.16em",
                    textTransform: "uppercase",
                    color: C.yellow,
                    padding: "18px 10px 6px",
                  }}
                >
                  {g.key}
                </td>
              </tr>
              {g.items.map((m, i) => (
                <tr key={g.key + i}>
                  <Td>
                    {m.name}
                    {m.note && (
                      <div style={{ fontSize: 12.5, color: C.lineDim, marginTop: 4, lineHeight: 1.45 }}>{m.note}</div>
                    )}
                  </Td>
                  <Td dim mono style={{ fontSize: 12.5 }}>{m.spec || "—"}</Td>
                  <Td align="right" mono>{m.quantity || "—"}</Td>
                  <Td align="right" mono dim>{m.unit_cost_estimate || "—"}</Td>
                  <Td align="right" mono style={{ fontWeight: 600 }}>{m.total_estimate || "—"}</Td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ResultsStage = ({ result, blueprintUrl, onReset }) => {
  const materials = Array.isArray(result.materials) ? result.materials : [];
  const steps = Array.isArray(result.steps) ? result.steps : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const low = result.total_cost_low;
  const high = result.total_cost_high;

  // Nothing to take off — usually the upload wasn't a plan sheet. Say so plainly
  // instead of rendering an empty takeoff.
  if (materials.length === 0 && steps.length === 0) {
    return (
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "70px 20px", textAlign: "center" }}>
        <p style={{ fontFamily: FONT.head, fontSize: 30, letterSpacing: "0.08em", margin: "0 0 14px", color: C.orange }}>
          NOTHING TO TAKE OFF
        </p>
        <p style={{ fontSize: 16, lineHeight: 1.65, color: C.lineDim, margin: "0 0 10px" }}>
          {result.summary || "That image didn't contain a construction plan this could read."}
        </p>
        <p style={{ fontSize: 14.5, color: C.lineDim, margin: "0 0 28px" }}>
          Upload a photo or scan of a plan sheet — a floor plan, foundation plan, elevation or
          section — with the drawing filling the frame.
        </p>
        {blueprintUrl && (
          <img
            src={blueprintUrl}
            alt="What was uploaded"
            style={{ maxWidth: 240, maxHeight: 200, objectFit: "contain", border: `1px solid ${C.panelEdge}`, padding: 6, marginBottom: 28 }}
          />
        )}
        <div>
          <Btn kind="primary" onClick={onReset}>Try another image</Btn>
        </div>
      </div>
    );
  }

  const facts = [
    ["Type", result.project_type],
    ["Footprint", result.dimensions?.description],
    ["Area", result.dimensions?.area_sqft ? `${result.dimensions.area_sqft} sq ft` : null],
    ["Line items", materials.length || null],
    ["Confidence", typeof result.confidence === "number" ? `${result.confidence}%` : null],
  ].filter(([, v]) => v != null && v !== "");

  return (
    <div className="sheet" style={{ maxWidth: 1180, margin: "0 auto", padding: "22px 20px 80px" }}>
      {/* Title block, like the corner of a drawing */}
      <div style={{ border: `1px solid ${C.panelEdge}`, padding: "18px 20px", background: `${C.paperDeep}99` }}>
        <p style={{ fontFamily: FONT.head, fontSize: 28, letterSpacing: "0.04em", margin: "0 0 10px", lineHeight: 1.15 }}>
          {result.project_name || "Untitled takeoff"}
        </p>
        <div style={{ display: "flex", gap: 26, flexWrap: "wrap" }}>
          {facts.map(([k, v]) => (
            <div key={k}>
              <p
                style={{
                  fontFamily: FONT.head,
                  fontSize: 11.5,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: C.lineDim,
                  margin: "0 0 2px",
                }}
              >
                {k}
              </p>
              <p className="num" style={{ fontSize: 15, margin: 0 }}>{v}</p>
            </div>
          ))}
        </div>
        {result.summary && (
          <p style={{ fontSize: 14.5, color: C.lineDim, lineHeight: 1.65, margin: "16px 0 0", maxWidth: 820 }}>
            {result.summary}
          </p>
        )}
      </div>

      {warnings.length > 0 && (
        <>
          <Rule label="Warnings" />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {warnings.map((w, i) => (
              <div
                key={i}
                style={{
                  borderLeft: `3px solid ${C.orange}`,
                  background: `${C.orange}12`,
                  padding: "12px 16px",
                  fontSize: 14.5,
                  lineHeight: 1.55,
                }}
              >
                {w}
              </div>
            ))}
          </div>
        </>
      )}

      {materials.length > 0 && (
        <>
          <Rule label="Materials takeoff" />
          <TakeoffTable materials={materials} />
          <div
            style={{
              borderTop: `2px solid ${C.yellow}`,
              marginTop: 4,
              paddingTop: 14,
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "baseline",
              gap: 18,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontFamily: FONT.head,
                fontSize: 14,
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                color: C.lineDim,
              }}
            >
              Estimated total
            </span>
            <span className="num" style={{ fontSize: 28, color: C.yellow, fontWeight: 600 }}>
              {money(low)} – {money(high)}
            </span>
          </div>
          <p style={{ textAlign: "right", color: C.lineDim, fontSize: 12.5, marginTop: 6 }}>
            Materials only. Excludes labour, equipment, permits and tax.
          </p>
        </>
      )}

      {steps.length > 0 && (
        <>
          <Rule label="Sequence" />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {steps.map((s, i) => (
              <div
                key={i}
                style={{
                  display: "grid",
                  gridTemplateColumns: "54px 1fr",
                  gap: 16,
                  padding: "14px 0",
                  borderBottom: `1px solid ${C.panelEdge}55`,
                }}
              >
                <span className="num" style={{ fontSize: 20, color: C.yellow }}>
                  {String(s.step ?? i + 1).padStart(2, "0")}
                </span>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
                    <p style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{s.title}</p>
                    {s.duration && (
                      <span className="num" style={{ fontSize: 13, color: C.lineDim, whiteSpace: "nowrap" }}>
                        {s.duration}
                      </span>
                    )}
                  </div>
                  {s.detail && (
                    <p style={{ fontSize: 14.5, color: C.lineDim, lineHeight: 1.6, margin: "5px 0 0" }}>{s.detail}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {blueprintUrl && (
        <>
          <Rule label="Source sheet" />
          <div style={{ border: `1px solid ${C.panelEdge}`, padding: 10, position: "relative", textAlign: "center" }}>
            <Ticks />
            <img
              src={blueprintUrl}
              alt="Analyzed plan sheet"
              style={{ maxWidth: "100%", maxHeight: 520, objectFit: "contain" }}
            />
          </div>
        </>
      )}

      <div className="no-print" style={{ display: "flex", gap: 12, marginTop: 30, flexWrap: "wrap" }}>
        <Btn kind="primary" onClick={() => window.print()}>Print / save PDF</Btn>
        <Btn kind="ghost" onClick={onReset}>New takeoff</Btn>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════
export default function BuilderAI() {
  const [result, setResult] = useState(null);
  const [blueprintUrl, setBlueprintUrl] = useState(null);
  const [view, setView] = useState("takeoff");

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  // Show new results from the top, unless they arrived while the calculator was open.
  useEffect(() => {
    if (result && view === "takeoff") window.scrollTo(0, 0);
  }, [result]);

  const reset = () => {
    setResult(null);
    setBlueprintUrl(null);
  };

  return (
    <>
      <GlobalStyles />
      <div className="grid-bg" style={{ minHeight: "100vh" }}>
        <Header view={view} onView={setView} onReset={reset} showReset={!!result && view === "takeoff"} />
        {/* Both views stay mounted, so switching never loses an upload, a running
            analysis or a half-filled calculator. */}
        <main hidden={view !== "takeoff"}>
          {result ? (
            <ResultsStage result={result} blueprintUrl={blueprintUrl} onReset={reset} />
          ) : (
            <CaptureStage
              active={view === "takeoff"}
              onAnalyzed={(r, url) => {
                setResult(r);
                setBlueprintUrl(url);
              }}
            />
          )}
        </main>
        <main hidden={view !== "concrete"}>
          <ConcreteCalculator />
        </main>
      </div>
    </>
  );
}

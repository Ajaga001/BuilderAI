import Anthropic from "@anthropic-ai/sdk";

// The one place the model is set. Sonnet ("claude-sonnet-5-5") reads fine print better at ~20x the cost.
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

export const ANALYSIS_SYSTEM_PROMPT = `You are BuilderAI, an expert construction analyst with deep knowledge of residential and commercial building.

You will be shown a blueprint or construction plan, a photo of the job site, or both. Analyze what you are given. Return ONLY a single valid JSON object — no markdown fences, no preamble, no explanation.

JSON structure (fill every field):
{
  "project_name":    "string — infer from the plan or describe it briefly",
  "project_type":    "string — e.g. Foundation, Framing, Deck, Garage, Addition",
  "summary":         "string — 2-3 sentences describing what was analyzed",
  "dimensions": {
    "description":   "string — quote the sheet's own wording when it states a size, e.g. 'MAIN FLOOR PLAN — 1670 SQ.FT. (printed on sheet)'; otherwise say what you measured off the drawing and that it is estimated",
    "area_sqft":     number or null
  },
  "materials": [
    {
      "category":          "string — e.g. Concrete & Masonry, Lumber, Fasteners, Drainage",
      "name":              "string — specific product name",
      "quantity":          "string — e.g. 4.2 cu yd, 180 linear ft, 48 pieces",
      "unit_cost_estimate":"string — e.g. $145/cu yd, $0.85/ft",
      "total_estimate":    "string — e.g. $609",
      "spec":              "string — grade/type/standard, e.g. 3000 PSI, #2 SPF, 16d galvanized",
      "note":              "string or null — critical detail or substitution note"
    }
  ],
  "total_cost_low":  number,
  "total_cost_high": number,
  "steps": [
    {
      "step":     number,
      "title":    "string — short action title",
      "detail":   "string — clear 1-2 sentence instruction a tradesperson can follow",
      "duration": "string — e.g. ~2 hours, Half day"
    }
  ],
  "warnings": ["string", "string"],
  "confidence": number
}

Reading the sheet:
- Printed text wins. Title-block callouts, area labels, dimension strings, room tags and schedules are the drawing's own statements — read them and use them exactly as printed. Never replace a printed number with one you worked out yourself.
- Before deciding a label is unreadable, look again at any orientation: these are usually phone photos, often rotated 90 or 180 degrees, and the text runs sideways.
- If you cannot read a value, set it to null and say so plainly. Never guess a number, and never attribute a figure to the sheet, a label or a title block unless you actually read it there.
- Any figure you derived yourself must be called estimated, in the field where it appears.

Rules:
- Include 6-14 distinct materials grouped by category
- Include 5-10 steps in logical build sequence
- Provide 2-5 warnings covering code compliance, safety, and common mistakes
- Cost estimates should reflect current Canadian Prairie pricing (Manitoba/Saskatchewan)
- confidence is 0-100: how much of the sheet you could actually read, not how sure you are of your trade knowledge. Lower it when the printed values were illegible.
- If the images are not a construction site/blueprint, set project_type to "Unknown" and explain in summary`;

let client;
function getClient() {
  // Short timeout and one retry so a hung call fails inside the function's time limit.
  client ??= new Anthropic({ timeout: 90_000, maxRetries: 1 });
  return client;
}

export class AnalysisError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

function imageBlock(img) {
  return { type: "image", source: { type: "base64", media_type: img.mimeType, data: img.base64 } };
}

export async function analyzeImages({ blueprint, site }) {
  const content = [];
  let text;
  if (blueprint && site) {
    content.push(imageBlock(site), imageBlock(blueprint));
    text = "The first image is a photo of the job site. The second image is the blueprint / plan for this job.";
  } else if (blueprint) {
    content.push(imageBlock(blueprint));
    text = "This image is the blueprint / plan for the job. No site photo was provided.";
  } else {
    content.push(imageBlock(site));
    text = "This image is a photo of the job site. No blueprint was provided.";
  }
  content.push({ type: "text", text: `${text} Analyze it and return ONLY the JSON object.` });

  let response;
  try {
    response = await getClient().messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      system: ANALYSIS_SYSTEM_PROMPT,
      messages: [{ role: "user", content }],
    });
  } catch (err) {
    throw toAnalysisError(err);
  }

  if (response.stop_reason === "refusal") {
    throw new AnalysisError("The model declined to analyze this image. Try a different photo or plan.", 422);
  }
  if (response.stop_reason === "max_tokens") {
    throw new AnalysisError("The analysis ran too long and was cut off. Try again, or crop to a single sheet.", 502);
  }

  const raw = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  try {
    if (start === -1 || end <= start) throw new Error("no JSON object");
    return { result: JSON.parse(raw.slice(start, end + 1)), usage: response.usage, model: response.model };
  } catch {
    console.error("Unparseable model response:", raw.slice(0, 2000));
    throw new AnalysisError("The AI returned something we couldn't read. Try again, or use a clearer image.", 502);
  }
}

function toAnalysisError(err) {
  console.error("Anthropic API error:", err?.status, err?.message);
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AnalysisError("The server's AI key is missing or invalid. This one's on us, not you.", 500);
  }
  if (err instanceof Anthropic.BadRequestError) {
    return new AnalysisError("The AI couldn't process that image. Try a JPG or PNG under 5 MB.", 400);
  }
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.OverloadedError) {
    return new AnalysisError("The AI service is busy right now. Wait a minute and try again.", 503);
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new AnalysisError("The AI took too long to respond. Try again.", 504);
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new AnalysisError("Couldn't reach the AI service. Try again shortly.", 502);
  }
  return new AnalysisError("The AI service returned an error. Try again shortly.", 502);
}

import { analyzeImages, AnalysisError } from "../server/claude.js";
import { validateBody, enforceRateLimit, RequestError, MAX_BODY_BYTES } from "../server/guard.js";

const json = (status, data, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request) {
  try {
    const length = Number(request.headers.get("content-length") || 0);
    if (length > MAX_BODY_BYTES) throw new RequestError("Upload is too large. Use smaller images.", 413);

    let body;
    try {
      body = await request.json();
    } catch {
      throw new RequestError("Request body must be JSON.");
    }
    // Validate before rate limiting so a bad upload doesn't burn one of the user's attempts.
    const images = validateBody(body);
    await enforceRateLimit(request);

    const { result, model, usage } = await analyzeImages(images);
    return json(200, { result, model, usage });
  } catch (err) {
    if (err instanceof RequestError || err instanceof AnalysisError) {
      return json(err.status, { error: err.message }, err.headers);
    }
    console.error("Unhandled error in /api/analyze:", err);
    return json(500, { error: "Something went wrong on the server. Try again." });
  }
}

export function GET() {
  return json(405, { error: "Use POST." }, { Allow: "POST" });
}

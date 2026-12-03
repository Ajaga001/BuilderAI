import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// The browser resizes images to ~1568px JPEGs (well under 1 MB), so these limits only stop abuse.
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_BODY_BYTES = 9 * 1024 * 1024;

const PER_IP_PER_HOUR = Number(process.env.RATE_LIMIT_PER_HOUR || 8);
const GLOBAL_PER_DAY = Number(process.env.RATE_LIMIT_GLOBAL_PER_DAY || 200);

export class RequestError extends Error {
  constructor(message, status = 400, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

function sniffType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return "image/png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buf.toString("ascii", 0, 4) === "GIF8") return "image/gif";
  if (buf.toString("ascii", 0, 4) === "%PDF") return "application/pdf";
  return null;
}

function checkImage(img, label) {
  if (img == null) return null;
  if (typeof img !== "object" || typeof img.base64 !== "string" || !img.base64) {
    throw new RequestError(`The ${label} upload was empty or malformed.`);
  }
  // Decoded size without decoding the whole thing.
  const bytes = Math.floor((img.base64.length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES) {
    throw new RequestError(`The ${label} image is too large (max ${MAX_IMAGE_BYTES / 1024 / 1024} MB).`, 413);
  }
  const type = sniffType(Buffer.from(img.base64.slice(0, 32), "base64"));
  if (type === "application/pdf") {
    throw new RequestError("PDFs aren't supported. Upload images only (JPG, PNG or WebP). Export or screenshot the plan page first.", 415);
  }
  if (!type) {
    throw new RequestError(`The ${label} file isn't a supported image. Upload images only (JPG, PNG or WebP).`, 415);
  }
  return { base64: img.base64, mimeType: type };
}

export function validateBody(body) {
  if (!body || typeof body !== "object") throw new RequestError("Request body must be JSON.");
  const blueprint = checkImage(body.blueprint, "blueprint");
  const site = checkImage(body.site, "site photo");
  if (!blueprint && !site) throw new RequestError("Upload a blueprint or a site photo to analyze.");
  return { blueprint, site };
}

let limiters;
function getLimiters() {
  if (limiters !== undefined) return limiters;
  const configured =
    (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) &&
    (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN);
  if (!configured) return (limiters = null);
  const redis = Redis.fromEnv();
  limiters = {
    ip: new Ratelimit({ redis, prefix: "builderai:ip", limiter: Ratelimit.slidingWindow(PER_IP_PER_HOUR, "1 h") }),
    global: new Ratelimit({ redis, prefix: "builderai:global", limiter: Ratelimit.fixedWindow(GLOBAL_PER_DAY, "1 d") }),
  };
  return limiters;
}

export function clientIp(request) {
  const fwd = request.headers.get("x-forwarded-for");
  return (fwd && fwd.split(",")[0].trim()) || request.headers.get("x-real-ip") || "unknown";
}

export async function enforceRateLimit(request) {
  const l = getLimiters();
  if (!l) {
    // Deployed without Redis means no limit at all, so refuse rather than run up the bill.
    if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview") {
      throw new RequestError("Analysis is temporarily unavailable (rate limiter not configured).", 503);
    }
    return;
  }
  const ip = clientIp(request);
  const perIp = await l.ip.limit(ip);
  if (!perIp.success) {
    const mins = Math.max(1, Math.ceil((perIp.reset - Date.now()) / 60000));
    throw new RequestError(
      `You've hit the limit of ${PER_IP_PER_HOUR} analyses per hour. Try again in about ${mins} min.`,
      429,
      { "Retry-After": String(mins * 60) },
    );
  }
  const global = await l.global.limit("all");
  if (!global.success) {
    throw new RequestError("The demo has reached its daily analysis limit. Try again tomorrow.", 429);
  }
}

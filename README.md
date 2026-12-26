# BuilderAI

Photograph a page of construction drawings and get a materials takeoff back: line items
with quantities, unit costs and totals, a build sequence, and code and safety warnings.

**Live:** https://builderai-eosin.vercel.app

Point it at a floor plan, foundation plan, elevation or section. Optionally add a photo of
the site so the estimate can account for what is already built. Results print to PDF, and
the whole thing works on a phone so it can be used on site.

## Stack

- **React 18 + Vite** — single-page front end, no UI framework, styling written by hand
- **Vercel serverless function** (`/api/analyze`) — holds the Anthropic key and the prompt
- **Claude Haiku 5.5** via `@anthropic-ai/sdk` — reads the images, returns structured JSON
- **Upstash Redis** via `@upstash/ratelimit` — per-IP and global rate limiting

## How the API key is protected

The first version of this app asked the user for their own Anthropic key and called the API
straight from the browser. That is fine for a personal demo and wrong for anything public:
the key sits in `localStorage` where any visitor can read it out of devtools.

It now works like this:

- The browser resizes the images and POSTs them to `/api/analyze`. That is all it knows how
  to do — there is no key, no model name and no prompt in the client bundle.
- The function reads `ANTHROPIC_API_KEY` from the environment. It has no `VITE_` prefix, so
  Vite will not inline it into the build even by accident.
- Uploads are checked by their actual file signature, not their name or declared MIME type:
  3 MB per image, 9 MB per request, images only.
- Rate limits are enforced in Redis, not in memory, so they survive across serverless
  instances: 8 analyses per IP per hour, 200 per day across everyone, both configurable.
- If Redis is not configured, a production deploy **refuses to analyze** rather than running
  with no limit at all. A missing rate limiter is a billing risk, so it fails closed.
- Requests are validated before the rate limiter runs, so a malformed upload doesn't consume
  one of the user's attempts.

## Accuracy

Tested against two sets from different builders and different trades, each scored against a
written baseline recorded before anything was run through the app. Full results in
`ACCURACY.md`.

**Residential permit set, 8 sheets (J&G Homes).** Sheet type and number identified 8/8. Both
sheets carrying a legible floor-area callout returned it correctly; the other six returned
`null` with a reason rather than a guess. One error: it called A8's left/right elevations
"north and west".

**Structural steel shop drawing (Hamilton Iron / IKONA).** A different trade with conventions
the app had not seen — weld symbols, piece marks, a fabrication parts list. Every printed
value it quoted was correct: project, fabricator, mark, revision, grid and elevation, both
member lengths, the angle section, stud count and diameter, total weight, steel grade, and the
FOR APPROVAL PURPOSES ONLY stamp, which it raised as its first warning. Where the parts list
left the bolt rows blank it returned "Unknown" instead of a quantity.

Across both sets it invented no numbers and attributed nothing to a sheet that wasn't printed
on it.

The gap between the two sets is image quality, not difficulty. The residential sheets were
zoomed screenshots of a scan and came back at 20–25% confidence; the steel drawing was a
straight phone photo and came back at 68%. The harder document was read more accurately.

### The error worth reading about

Early runs returned a floor area of 1,305 sq ft, then 1,575 sq ft, for a sheet whose title
block prints **1670 SQ.FT.** — and both times claimed to have read it off the sheet. The model
was filling a required field with a plausible estimate and describing the estimate as a
reading. Two runs, two different wrong answers, both confident.

The baseline is the only reason that was caught. The fix was in the prompt, not the code:
printed values are authoritative; unreadable values return `null` with a reason; derived
figures must be labelled estimated; and confidence means how much of the sheet was legible.
After that, both legible sheets returned 1670 and the illegible ones returned `null`.

## Known limitations

- **Quantity extraction depends on the photograph.** With a clear, upright, full-frame photo
  it reads printed values correctly. With a degraded image it says so and returns `null` —
  which is the right behaviour, but it means the output is only as good as the picture.
- **Two sets so far.** One residential permit set and one steel shop drawing, both from
  Manitoba firms. Encouraging across trades, but not a broad sample.
- **Costs are generic.** Prices reflect typical Canadian Prairie rates, not supplier quotes.
  They are estimates and should be treated as a starting point, never an order.
- **Materials only.** No labour, equipment, permits or tax.
- **Haiku 5.5 thinks by default**, so roughly a third of the output tokens on each run are
  reasoning tokens. Swap `CLAUDE_MODEL` for a Sonnet model to read fine print better, at
  substantially higher cost per run.

## Running it locally

```bash
npm install
cp .env.example .env.local   # then fill in ANTHROPIC_API_KEY
npm run dev
```

`npm run dev` serves `/api/analyze` locally through a small Vite plugin, so the key stays
server-side in development too. Redis is optional locally; without it rate limiting is
skipped, and that is allowed only outside production.

## Deploying

Set `ANTHROPIC_API_KEY` in the Vercel project, then add an Upstash Redis integration and
connect it to the project — it provides `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which the
rate limiter reads. Without Redis the deployed function returns 503 by design.

## Layout

- `src/BuilderAI.jsx` — the whole front end: capture, upload, the takeoff sheet
- `api/analyze.js` — the serverless route
- `server/claude.js` — model, prompt, Anthropic call, error mapping
- `server/guard.js` — upload validation and rate limiting
- `reference/lot41-block45/` — the written baseline for the residential test set. The
  drawings themselves are not in the repo; they belong to the firms that drew them.
- `ACCURACY.md` — sheet-by-sheet accuracy results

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

Tested against `reference/lot41-block45/`, a 9-page residential permit set, with
`ANALYSIS.md` in that folder as a written baseline recorded before any of it was run through
the app. Full results in `ACCURACY.md`.

| | Result |
|---|---|
| Sheet type and number identified | 8/8 |
| Printed floor area read correctly | 2/2 (the two sheets where it is legible) |
| Numbers invented and attributed to the sheet | 0 |
| Known errors | 1 — called A8's left/right elevations "north and west" |

The interesting part is what it took to get there. Early runs returned a floor area of 1,305
sq ft, then 1,575 sq ft, for a sheet whose title block prints **1670 SQ.FT.** — and in both
cases claimed it had read the figure off the sheet. The model was filling a required field
with a plausible estimate and describing the estimate as a reading.

The fix was in the prompt, not the code: printed values are authoritative and must be used
exactly; unreadable values return `null` with a reason; anything derived has to be labelled
as estimated; and confidence means how much of the sheet was legible, not how confident the
model feels. After that, both legible sheets returned 1670 and the six illegible ones
returned `null` instead of a guess.

## Known limitations

- **Quantity extraction is not reliable yet.** Six of the eight test sheets came back at
  20–25% confidence because the dimension strings are not legible at the resolution of the
  test images. Sheet identification is solid; reading fine print is not.
- **One building, one builder.** The reference set is a single residential permit set from
  one firm. There is no evidence yet that it generalises to other drawing conventions.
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
- `reference/lot41-block45/` — the test blueprint set and its written baseline
- `ACCURACY.md` — sheet-by-sheet accuracy results

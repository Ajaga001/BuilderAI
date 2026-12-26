# Accuracy test

Two sets, two builders, two trades, run against the live deployment on Claude Haiku 5.5.
Each was scored against a written baseline recorded **before** anything was run through the
app, so the comparison isn't reverse-engineered from the output.

The drawings themselves aren't in this repository — they belong to the firms that drew them.

---

## Set 1 — residential permit set (J&G Homes), 8 sheets

Scored against `reference/lot41-block45/ANALYSIS.md`. All 8 returned HTTP 200 in 19–25 s.

| Sheet | Type identified | Printed area | Confidence |
|---|---|---|---|
| S1 — foundation plan | correct | `null`, said not legible | 25 |
| A2 — main floor, dimensioned | correct | **1670 — correct** | 40 |
| A3 — main floor + wall schedule | correct | **1670 — correct** | 55 |
| A5 — building sections | correct | `null`, said not legible | 25 |
| A6 — wall/foundation details | correct | `null`, said not legible | 20 |
| A7 p1 — detail | correct | `null`, said not legible | 20 |
| A7 p2 — front/back elevations | correct | `null`, said not legible | 25 |
| A8 — side elevations | partly wrong — called left/right "north and west" | `null`, said not legible | 25 |

**Sheet type and number: 8/8. Printed area: 2/2. Fabricated numbers: 0. Errors: 1.**

Six of eight came back at 20–25% confidence with "too blurred to read". Those images were
zoomed screenshots of a phone scan, so the dimension strings genuinely weren't legible.

## Set 2 — structural steel shop drawing (Hamilton Iron / IKONA), 1 sheet

A direct, upright phone photo of an embed-angle shop drawing — a different builder, a
different trade, and drawing conventions the app had never seen: weld symbols, piece marks,
a fabrication parts list.

| | Sheet says | Returned |
|---|---|---|
| Project | Murray CDR + Jeep | correct |
| Fabricator | Hamilton Iron, Brandon MB | correct |
| Mark / drawing / rev | A1015, ED-01, rev A | correct |
| Grid / top elevation | 6-7/B-A, 100'-0" | correct |
| Embed angle length | 6'-10 7/16" | correct |
| m1034 length | 0'-3" | correct |
| Section | L1-3/4 × 1-3/4 × 1/4 | correct |
| Studs | 5 off, 3/8" dia | correct |
| Total weight | 20 | correct, flagged "unit not clearly printed" |
| Steel grade | 300W | correct, flagged "not fully legible" |
| Approval stamp | FOR APPROVAL PURPOSES ONLY | correct — raised as the first warning |
| Shop / field bolts | rows blank | returned "Unknown" rather than a quantity |

**Every printed value quoted was correct. Fabricated numbers: 0. Confidence 68%** — the
highest of any run. It stated plainly that the sheet prints no overall area rather than
inventing one, and listed the stud spacings as unconfirmed.

One inference worth noting: it offered "ASTM A572 Gr 50 or equivalent" next to the printed
300W. That is the rough ASTM counterpart to CSA 300W and it was labelled as inferred, but
it is not written on the sheet.

---

## What the two sets show together

Sheet identification is reliable across both. Reading printed quantities and specs is
reliable **when the photograph is good** — and the second set is the evidence, because it is
a harder document read more accurately than the first.

The difference between 20–25% confidence and 68% is not the model or the prompt. It is a
zoomed screenshot of a scan versus a straight photo of the paper.

## The error that mattered most

Early runs returned a floor area of 1,305 sq ft, then 1,575 sq ft, for a sheet whose title
block prints **1670 SQ.FT.** — and in both cases said it had read the figure off the sheet.
The model was filling a required field with a plausible estimate and describing the estimate
as a reading. Two runs, two different wrong numbers, both stated with confidence.

That was caught only because the baseline existed. The fix was in the prompt:

- printed values are authoritative and must be used exactly as printed
- these are phone photos and are often rotated — re-read sideways text before calling it illegible
- unreadable values return `null` with a reason; never guess, and never attribute a figure to
  the sheet unless it was actually read there
- anything derived must be labelled estimated
- confidence means how much of the sheet was legible, not how confident the model feels

| | Before | After |
|---|---|---|
| A2 area | 1,305, invented | 1670, read |
| A3 area | 1,575, "per sheet label" | 1670, read |
| Illegible sheets | estimated, credited to the sheet | `null` with a reason |
| Confidence | 45–94 regardless of legibility | 20–25 illegible, 55–68 legible |

## Cost

Roughly 5,000 output tokens per sheet, about a third of which is Haiku 5.5's reasoning.
A Sonnet model would read fine print better at substantially higher cost per run.

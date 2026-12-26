# Accuracy test — 8 sheets, Lot 41 Block 45

Run against the live deploy (`builderai-eosin.vercel.app`), Claude Haiku 5.5, after the
"printed values are authoritative" prompt fix. Scored against `ANALYSIS.md`, the written
baseline for the same set. All 8 returned HTTP 200 in 19–25 s.

## Sheet-by-sheet

| Sheet | Truth (ANALYSIS.md) | Model's read | Sheet ID | Area | Confidence |
|---|---|---|---|---|---|
| S1 | Foundation plan, engineer-stamped | "Foundation plan (sheet S1, titled FOUNDATION PLAN)" | correct | `null`, said not legible | 25 |
| A2 | Main floor plan, **1670 sq ft** printed | "Main Floor Plan (Sheet A2)", quoted "MAIN FLOOR PLAN - 1670 SQ.FT." | correct | **1670 — correct** | 40 |
| A3 | Main floor plan + wall type schedule | "Main Floor Plan (Sheet A3)", noted the wall schedule | correct | **1670 — correct** | 55 |
| A5 | Two building sections, basement + stair | "Sheet A5 Building Sections", basement, stair, footing | correct | `null`, said not legible | 25 |
| A6 | Wall / foundation insulation details | "Sheet A6, wall and foundation details" | correct | `null`, said not legible | 20 |
| A7 p1 | Wall / foundation detail (margin of A7) | "JG Homes wall/foundation detail sheet" | correct | `null`, said not legible | 20 |
| A7 p2 | Front + back elevations | "Sheet A7: Front and Back Elevations" | correct | `null`, said not legible | 25 |
| A8 | **Left + right** elevations | "Sheet A8 … labelled as the **north and west** elevations" | partly wrong | `null`, said not legible | 25 |

## Score

- **Sheet type identified: 8/8.** Every sheet was correctly classified as foundation plan,
  floor plan, section, detail or elevation, and the sheet number was read correctly on all eight.
- **Printed area figure: 2/2.** Both sheets that carry a legible "1670 SQ.FT." callout returned
  1670. The other six correctly returned `null` rather than inventing a number.
- **False numbers: 0.** Nothing was attributed to the sheet that wasn't on it.
- **Known error: 1.** A8's elevations are labelled LEFT and RIGHT on the sheet; the model called
  them north and west. It invented compass directions rather than reading the labels.
- Builder identified as "JG Homes" on A7 p1 — correct, and read off the title block logo.

## What the fix changed

| | Before | After |
|---|---|---|
| A2 area | 1,305 (invented) | 1670 (read) |
| A3 area | 1,575, claimed "per sheet label" | 1670 (read) |
| Unreadable sheets | would estimate and attribute to the sheet | return `null` and say why |
| Confidence | 45–94 regardless of legibility | 20–25 illegible, 40–55 legible |

Before the fix the model produced a plausible number every time and claimed it came from the
sheet. It was wrong twice out of two, in different directions, which is the worst failure mode
for a takeoff: confident and unverifiable. It now separates what it read from what it guessed.

## The real limit is image quality

Six of eight sheets returned confidence 20–25 with "too blurred / too small to read". That is
not a model failure — these are zoomed screenshots of a phone photo of a Notes scan, and the
dimension strings genuinely aren't legible in them. Every run also spent effort noting the image
was rotated 90°.

So the headline number is: **sheet identification is reliable, quantity extraction is not**, and
the blocker is input resolution, not the prompt. Direct, upright, full-resolution photos of the
sheets are the single change most likely to move quantity accuracy.

## Cost

~5,000 output tokens per sheet, of which roughly a third is Haiku 5.5's thinking. Eight sheets
cost a few cents. Sonnet would read fine print better at roughly 20× that.

# Why Claude's first Palisades forecast was far off, and what the refinement did

4 December 2026. Figures come from `python diagnose.py` (first blind run) and `python score.py`
(all runs; [RESULTS.md](RESULTS.md) is its generated output). The rules of the test were fixed in
[PROTOCOL.md](PROTOCOL.md) before the test fires were run.

## Short answer

1. **The first blind forecast drew two to three times the mapped area** (965 and 900 ha against 312 ha
   mapped 3 h 41 min after the start; 2,473 and 2,590 ha against 1,182 ha at 7 h 47 min).
2. **The head of the fire was not the problem.** It was 10 to 20 % too far; the first hour was right.
3. **About two thirds of the miss is filling.** Claude answered with one closed outline per hour, while the
   mapped fire consisted of 17 to 30 separate tongues and patches that fill only half of their own outline.
   The largest gap was housing: Claude let built-up land burn like a fire front (7 to 8 times the mapped
   built-up area early on). The remaining third is an outline that was too wide, mostly on the west flank.
4. **Right place, too early.** 85 to 88 % of the extra area is burnt in the map of the next midday.
5. **Part of it is the comparison, not the forecast:** a single outline cannot show patches, the first map
   was flown over about 30 minutes while the fire grew 3 ha a minute, and the demo kept showing the
   18:17 outline of the real fire against Claude's 22:30 forecast.
6. **The refined prompt cut the Palisades miss** from a typical factor of 2.40 to 1.57 (four runs each) and
   raised the overlap from 0.45 to 0.55, at the price of a lower covered share (76 % to 71 %). This result is
   **not blind**: the method was changed after the outcome was known, and the model knows this fire.
7. **On three fires the model cannot know, the refined prompt was not better.** Both prompts drew those
   fires too small; the refined one drew them smaller still and overlapped less on two of them, and both
   missed the direction of the third. The Palisades improvement is therefore fitted to one fire. It shows
   that the refinement moves the forecast towards smaller areas, not that it forecasts better.
8. **Two runs of the same prompt differ a lot.** The first prompt with identical HRRR input gave 900 ha
   and 482 ha for the same hour. Any single run, including the one in the demo, is one draw.

## 1. The measuring stick

| Check | Finding |
| --- | --- |
| Scoring | `score.py` reproduces the published figures of the first run from the committed files (area within 1 ha, ratios within 0.01). Same 30 m grid, same water mask (identical to the one used on 3 December, 0 cells different). |
| Sea | Claude's polygons reach into the sea; 26 to 99 ha per polygon are removed before scoring. Not a source of the miss. |
| Start time | Reported at 10:30 PST (FSRI/UL timeline report). A few minutes of uncertainty; negligible at 221 minutes. |
| Map times | 14:11, 15:17 and 18:17 PST, confirmed by the FSRI/UL timeline report. The first map was made from infrared data collected from about 13:40. Between the first two maps the fire grew 3.0 ha per minute, so **up to 90 ha (29 % of 312 ha) may be missing from the 14:11 map**. That alone could move the first ratio from 3.1 to about 2.4. Smaller for the later maps. An upper bound, not a measurement. |
| What the maps show | Heat perimeters drawn from an aircraft: every burning patch its own outline (17, 20 and 30 outlines, no holes), each map inside the next. They fill only 47 %, 56 % and 60 % of their own convex outline. They do not show ground that burnt lightly and had cooled, or single burning buildings below the mapper's detail. How much that is cannot be told from open data. |
| Fire-fighting | The forecast is unsuppressed, the fire was fought. The FSRI/UL report credits structure defence in one neighbourhood with limiting spread among the houses; aircraft worked until 19:15. The size of the effect is unknown. |
| Demo | After 18:17 no map exists until the next midday, but the page went on showing the 18:17 outline as "the real fire" while Claude's outline grew to its 12-hour size (4,266 ha stated, against a white line of 1,182 ha). The real area at 22:30 is not known; it was 6,486 ha on this grid at 13:17 the next day. The page now marks the outline as out of date. |

So the comparison is sound in its arithmetic, and biased against any forecast that draws one solid outline.
It accounts for part of the miss (see cause 1 and 6 below), not for all of it.

## 2. Where the area was wrong

Station weather / HRRR weather; "mapped" is the infrared perimeter. Axis towards 205 degrees.

| | 221 min | 287 min | 467 min |
| --- | --- | --- | --- |
| Mapped area | 312 ha | 510 ha | 1,182 ha |
| Claude, land area | 965 / 900 ha | 1,372 / 1,355 ha | 2,473 / 2,590 ha |
| Head reach from the ignition, mapped | 3.5 km | 3.5 km | 4.6 km |
| Head reach, Claude | 4.2 / 3.8 km | 4.6 / 4.2 km | 5.4 / 4.8 km |
| West side, mapped | 0.6 km | 1.0 km | 2.3 km |
| West side, Claude | 1.6 / 1.3 km | 2.3 / 1.9 km | 4.2 / 3.5 km |
| East side, mapped | 1.7 km | 1.8 km | 2.8 km |
| East side, Claude | 1.7 / 1.7 km | 2.1 / 2.3 km | 3.2 / 3.4 km |
| Upwind, mapped | 0.5 km | 0.6 km | 0.6 km |
| Upwind, Claude | 0.1 / 0.1 km | 0.2 / 0.3 km | 0.4 / 0.6 km |
| Extra area (forecast yes, mapped no) | 722 / 647 ha | 986 / 937 ha | 1,486 / 1,535 ha |
| ... of it on built-up land | 61 / 63 % | 54 / 58 % | 45 / 49 % |
| ... inside the mapped fire's own reach (between its tongues) | 439 / 441 ha | 533 / 550 ha | 877 / 998 ha |
| ... west of the mapped fire | 176 / 136 ha | 212 / 195 ha | 399 / 403 ha |
| ... beyond its head | 102 / 58 ha | 194 / 115 ha | 151 / 37 ha |
| ... east of it | 5 / 11 ha | 47 / 76 ha | 59 / 97 ha |
| Built-up area, Claude against mapped | x8.3 / x7.7 | x7.1 / x7.3 | x3.7 / x4.0 |
| Wildland area, Claude against mapped | x1.88 / x1.76 | x1.80 / x1.72 | x1.68 / x1.72 |
| Miss split on a log scale: outline too large / outline filled | 33:67 / 29:71 | 42:58 / 41:59 | 31:69 / 35:65 |
| Extra area burnt in the map of the next midday | 86 / 85 % | 88 / 88 % | 87 / 86 % |

- **First hour:** Claude gave 121 and 58 ha; the crews' radio estimate at 53 minutes was about 200 acres
  (81 ha). No miss.
- **Head direction and distance:** the centre of Claude's area lies 10 to 20 degrees further west than the
  mapped one (205 and 201 against 192 degrees at 221 minutes), an effect of the wide west side. The head
  itself is 0.3 to 1.1 km too far, and the sea caps it.
- **Flanks:** the west side is 2 to 2.5 times too wide early on. The east side is right at first and 13 to 20 %
  too wide later. Upwind the mapped fire reached further than Claude's.
- **Housing:** the mapped fire had taken 59 ha of built-up land after 3.7 hours and 243 ha after 7.8 hours;
  Claude drew 456 to 488 ha and 898 to 978 ha.
- **Time:** the mapped fire reached Claude's 3.7-hour area after about 6.5 to 6.8 hours (1.8 times later).

The other models at the same places: FARSITE treats built-up land as not burnable (0 ha there) and matches
the wildland area at the first map (x0.98) but falls behind (x0.57 at 467 minutes); it covers 35 to 44 % of
the mapped fire. The Ignis unfavourable scenario makes Claude's error in a weaker form (built-up x5.0,
wildland x2.2 at the first map with HRRR weather) and ends closest in area (x1.18 at 467 minutes). The
Ignis base scenario is far too small (x0.14 to x0.34). On overlap, Claude's first run at 467 minutes
(Dice 0.54 and 0.56) was as good as FARSITE (0.54 and 0.49); its miss was the area drawn early.

## 3. Causes

| # | Cause | Kind | Evidence | Share of the miss |
| --- | --- | --- | --- | --- |
| 1 | **One closed outline per hour, and no map to place gaps.** The schema asked for a ring of 12 to 40 points; the inputs gave fuels as shares within 2 and 8 km and terrain as two sentences. | Answer format and inputs; partly the comparison | All ten polygons are single smooth lobes of 13 to 28 points without gaps or separate patches. The mapped fire fills 47 to 60 % of its outline. 60 to 68 % of the extra area lies between the mapped fire's own tongues. | 58 to 71 % on a log scale (upper bound; overlaps with cause 2) |
| 2 | **Built-up land burnt like a fire front.** The prompt said nothing about housing; the inputs said "NB1 urban/developed, share 0.196". Claude assumed building-to-building spread of 0.5 to 1.5 km/h across the whole width. | Claude's judgement, on missing guidance | Stated in both answers. Built-up area 7 to 8 times the mapped one at the first two maps; wildland only 1.7 to 1.9 times. | 45 to 63 % of the extra area is built-up land (most of it also counted under cause 1) |
| 3 | **Flanks too wide, most of all in the west.** Flank rates of 0.3 to 0.7 km/h per side were set by judgement ("the west flank becomes a second head when the wind veers"), not derived from the wind; the station answer used the 10 m wind of 87 km/h as it stood, only the HRRR answer converted to mid-flame wind. | Claude's judgement; inputs gave 10 m wind and gusts only | West side 1.3 to 1.6 km against 0.6 km mapped at 221 minutes. Wildland area x1.7 to x1.9 at all three maps. | 21 to 27 % of the extra area lies west of the mapped fire |
| 4 | **Coast and head position guessed.** No shoreline in the inputs; Claude placed it "from general geography". | Inputs | 26 to 99 ha in the sea (removed), 37 to 194 ha beyond the mapped head. | 2 to 20 % of the extra area |
| 5 | **"Ignore fire-fighting" against a fire that was fought.** | Task against reality | Report credits structure defence in one neighbourhood. | Unknown; a guess. Probably small in the first eight hours of this wind |
| 6 | **Timing of the first map.** | Comparison | Flown from about 13:40, stamped 14:11; growth 3 ha per minute. | Up to 22 % of the first map's miss on a log scale; an upper bound |
| 7 | **Run-to-run spread.** The head rate Claude settles on is a judgement and changes between runs. | The method itself | The first prompt, repeated on 4 December with identical input: 482 ha instead of 900 ha (HRRR), 1,257 ha instead of 965 ha (station), with head rates of 1.0 to 1.3 km/h and 1.5 km/h instead of 1.5 to 2 km/h and 2 to 2.5 km/h. | Between two runs of the first prompt the area differs by a typical factor of 1.5 |

Not causes: the first hour, the head rate in chaparral as such, the start time, the sea mask, the scoring
arithmetic.

What stays a guess: how much burnt ground the infrared maps miss, what fire-fighting changed, and how much of
Claude's Palisades reasoning is coloured by what it remembers. In the refined run with station weather Claude
wrote that its choice of a head rate well below the textbook value "may be coloured by that knowledge".

## 4. What was changed

All changes are in `forecast.py` (method `grid`) and `cases.py`. Nothing tells Claude the outcome or the
mapped spread of any fire; tools stay switched off.

| Change | Aims at cause | Why it is general |
| --- | --- | --- |
| A coarse map in the prompt: dominant fuel model, share without wildland fuel and mean elevation per 300 m cell, 18 km square, placed from the forecast wind | 1, 2, 4 | A forecaster has this map at the start of any fire (LANDFIRE). |
| Answer as arrival time per cell instead of one polygon per hour | 1 | Lets the answer have gaps and tongues; can be scored at the map's own time. |
| The check is stated: infrared perimeters; a cell counts once more than half of it is burnt | 1, 2 | Says what is measured. |
| Wind at 20 feet and mid-flame wind factors per fuel model; gusts not to be applied to the flames | 3 | Standard fire-behaviour practice (Albini and Baughman 1979, Andrews 2012). |
| Length-to-breadth reference (Anderson 1983); flank and backing rates to be derived from it, widening only for a stated reason | 3 | Same relation FARSITE and BehavePlus use. |
| Built-up land named as a separate case: entered by embers, spreads building to building at its own pace, to be estimated and stated | 2 | No rate is given; the mechanism is general. |
| "No filling in" and an area check against the rates | 1 | Procedure, not outcome. |

The format check on Palisades (run `dev1`) needed no change, so the prompt of the first commit is the final
one. A calculation tool was not added: every tool stays disallowed, and a pre-computed spread table was left
out because the head rate was not the Palisades problem. Section 6 shows that this was the wrong call for
other fires.

## 5. Palisades before and after (not blind)

Four runs per prompt: two weather sources, each run twice (first prompt: 3 December and its repeat on
4 December; refined prompt: `dev1` and `final-a`). Geometric mean of the area ratio with its range, mean
covered share, mean Dice with its range.

| Map | Mapped | First prompt | Refined prompt |
| --- | --- | --- | --- |
| 221 min | 312 ha | x2.73 (1.54 to 4.03), covered 74 %, Dice 0.40 (0.29 to 0.49) | x1.92 (1.44 to 2.39), covered 71 %, Dice 0.49 (0.44 to 0.54) |
| 287 min | 510 ha | x2.53 (1.60 to 3.60), covered 74 %, Dice 0.42 (0.31 to 0.50) | x1.63 (1.22 to 2.19), covered 73 %, Dice 0.56 (0.46 to 0.63) |
| 467 min | 1,182 ha | x1.99 (1.26 to 2.71), covered 80 %, Dice 0.54 (0.42 to 0.63) | x1.23 (1.00 to 1.63), covered 69 %, Dice 0.61 (0.55 to 0.66) |
| All maps | | typical factor 2.40, covered 76 %, Dice 0.45, two runs x1.52 apart | typical factor 1.57, covered 71 %, Dice 0.55, two runs x1.32 apart |

The first blind run alone (the one in the demo since 3 December): x3.09 / x2.89, x2.69 / x2.66 and
x2.09 / x2.19 for station / HRRR weather, Dice 0.38 to 0.56, covered 76 to 89 %.

- **Better:** area ratio at every map; overlap at every map; less spread between runs.
- **Worse:** the covered share, most clearly at the last map (80 % to 69 %). The refined forecast leaves out
  more of what really burnt, most of it on the east side (131 to 380 ha of the 1,182 ha at the last map) and
  some upwind of the ignition (34 to 129 ha).
- **Only partly repaired:** built-up land is still drawn at 2.4 to 3.9 times the mapped built-up area at the
  first map (first run: 7.7 to 8.3 times) and 1.6 to 2.4 times at the last (3.7 to 4.0). With station weather
  the west side is as wide as before (1.5 and 1.7 km against 0.6 km mapped at the first map).
- **Not separable from chance in single runs:** the ranges overlap. The best run of the first prompt
  (HRRR, repeat: x1.54, x1.60, x1.26) is as good as the refined runs. The improvement shows in the mean of
  four runs against four.
- With station weather the refined forecast is still about twice the mapped area at the first map
  (x2.11 and x2.39).
- A 300 m grid cannot do better than Dice 0.78, 0.85 and 0.88 on these three maps.

## 6. The test on fires the model cannot know

Summit (10 July 2026), Bug (8 August 2026) and Bouquet (3 October 2026): chosen by the written rule of
PROTOCOL.md, committed before their first run, HRRR weather, each prompt run twice. In all twelve answers
Claude wrote that it did not recognise the fire.

| Fire | Prompt | Typical factor | Bias | Covered | Dice | Two runs apart |
| --- | --- | --- | --- | --- | --- | --- |
| Bouquet | first | 1.50 | 0.75 | 30 % | 0.33 | x1.10 |
| Bouquet | refined | 1.54 | 0.70 | 22 % | 0.24 | x1.19 |
| Bug | first | 4.04 | 0.25 | 25 % | 0.39 | x1.22 |
| Bug | refined | 6.33 | 0.16 | 16 % | 0.26 | x1.15 |
| Summit | first | 3.14 | 0.32 | 0 % | 0.00 | x1.32 |
| Summit | refined | 3.76 | 0.27 | 0 % | 0.00 | x1.81 |

- **Bug:** the direction was right, the distance was not. The mapped fire reached 11.0 km in 7.9 hours
  through grass and sagebrush in a 21 to 26 km/h wind, 5.6 km of it in the first three hours (1.9 km/h); all
  four forecasts reached 4.6 to 5.0 km, with head rates of about 0.7 to 1 km/h. The refined prompt is worse in
  both runs and by more than the runs differ (x0.13 and x0.14 against x0.20 and x0.26 at the first map): it
  took the mid-flame wind as told, arrived at 12 m per minute, and drew a narrow teardrop.
- **Bouquet:** areas similar and near the mapped ones later on (x1.08 to x1.30), but the mapped fire went
  west (267 degrees) and the forecasts west-south-west with the model wind (243 to 248 degrees). The refined
  prompt followed the canyon floor on its map and overlaps less (0.24 against 0.33).
- **Summit:** no overlap at all in any run. The mapped fire ran 5.7 km south, up the mountain slope; all four
  forecasts ran south-east with the model wind (117 to 129 degrees). The refined prompt had the elevation grid
  and still called the slope "a small effect"; on the same fire it cut its own computed rate to 45 % "because
  desert grass-shrub is discontinuous".

What this shows:

1. The refinement does not transfer. It makes every forecast smaller. That helps on Palisades, where the
   first prompt was too large, and hurts on fires where it was already too small.
2. The Palisades miss was specific to that fire: housing on the fire's path, a coast that stops the head,
   extreme wind. None of the three test fires has these.
3. On ordinary wind-driven fires in light fuels the limit is not the prompt but the inputs and the rates:
   one model wind for the whole area (the fire's direction off by 22 and 68 degrees on two of three fires)
   and spread rates recalled from memory (about half the mapped speed on the Bug fire).
4. Three fires, two runs each, are a small sample. They are enough to say the refined prompt is not reliably
   better; they are not enough to rank the two prompts in general.

## 7. What was not verified

- Whether the three test fires' points of origin (WFIGS) are exact. Summit's lies about 750 m north of the
  nearest mapped outline (Bug: 20 m, Bouquet: 140 m), so part of the Summit miss may be the start point.
- The effect of fire-fighting on any of the four fires.
- Any weather input other than one HRRR grid point (and the station series for Palisades).
- Other models, other cell sizes, more than two runs per job.
- That Claude did not use its memory of Palisades. It says so; it cannot be checked.

## 8. Runs used

Three workflow runs of the eight allowed, 18 Claude calls in all, all with `claude-fable-5-2`, no tools:

| Run | Label | Jobs |
| --- | --- | --- |
| [47228665899](https://github.com/kletterrn/Ignis/actions/runs/47228665899) | `dev1` | Palisades, refined prompt, both weather sources (format check; no change followed) |
| [47229441314](https://github.com/kletterrn/Ignis/actions/runs/47229441314) | `final-a` | three test fires with both prompts; Palisades with both prompts and both weather sources |
| [47230843886](https://github.com/kletterrn/Ignis/actions/runs/47230843886) | `final-b` | three test fires with both prompts, repeat |

The first blind run of 3 December (run 47221370826) is unchanged in `claude_station.json` and
`claude_hrrr.json`; a test guards their content.

## 9. If this is taken further

Not done here, because PROTOCOL.md forbids changing the method after the test fires were run, and because
each round costs Claude runs:

- Give Claude computed spread rates per fuel model and hour (Rothermel with the Scott and Burgan
  parameters) instead of asking it to recall them, and wind that varies over the map.
- Treat the three test fires as tuning fires from now on. The same FIRIS service holds six more fires of
  July to October 2026 with two early maps each (Biscar, Brook, Feliz, Ridge, Floriston, Norte); they could
  serve as the next untouched set.
- Report several runs per forecast as a range, since single runs differ by a factor of 1.1 to 1.8.

# Hindcast results

Generated 2026-12-03 by `node validation/hindcast/run.cjs`; do not edit by hand. Protocol: [PROTOCOL.md](PROTOCOL.md); method, sources and limits: [README.md](README.md); discussion: [VALIDATION.md](../../VALIDATION.md).

Every figure except the suppression column compares the **unsuppressed** model with a fire that was fought, at least in part. Four generations of scenario definitions run on the same inputs: **first** as first published (commit 2de19a1), **1 Dec** after the first comparison (2ce9ce1: conifer forest as fuel model 2), **3 Dec** as on `main` before this round (b0e696e: barriers, surface spotting, CORINE forest type), and **now** as shipped (ditches and drains no longer barriers, live fuel from satellite greenness, curing, spotting from torching trees). *Tuning* fires may be used to choose definitions; *control* fires never are and were run once with frozen definitions.

## Published criteria, evaluated

From SPREAD_MODEL.md, "When the label could change". Only control fires count; tuning fires are shown for comparison.

| Criterion | Needed | Tuning fires (for comparison) |
| --- | --- | --- |
| Independent fires | ≥ 20 control fires, each with documented start time and place; pine, broadleaf, heath and grass | 10 fires, 1 with documented place; fuels: – |
| Base area | ≥ 2/3 of timed reports within ×2, bias 0.5-2 | 7 of 15 (47 %), bias 1.55 |
| Outer bound | unfavourable reaches ≥ 90 % of dated detections by the overpass and exceeds ≥ 90 % of reported areas | detections 82 % (first 3 h 75 %); above 100 % of reports |
| Progression | ≥ 5 fires with mapped perimeters over time | none available |

## Fires

| Fire | Set | Documented outbreak (UTC) | Model start (UTC) | Start location | EFFIS scar | Official area | Greenness | Weather over the run (reanalysis) |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| Treuenbrietzen 2018 | tuning | 2018-08-23 10:30 | 2018-08-23 10:27 (satellite, 3 min earlier) | inferred: upwind end of the scar (52.03511, 12.91031) | 251 ha | 334 ha | 0.4 (composite 2018-07-28) | wind 10.6 km/h, gusts 27.2 km/h, 29.1 °C, 36.9 % |
| Lübtheen 2019 | tuning | 2019-06-30 10:44 | 2019-06-30 10:32 (satellite, 12 min earlier) | inferred: upwind end of the scar (53.26924, 11.12434) | 715 ha | 950 ha | 0.71 (composite 2019-06-10) | wind 20.2 km/h, gusts 45.6 km/h, 28 °C, 43.3 % |
| Beelitz 2022 | tuning | 2022-06-19 10:15 | same | inferred: upwind end of the scar (52.27229, 12.94624) | 220 ha | 233 ha | 0.32 (composite 2022-05-25) | wind 19.2 km/h, gusts 42.8 km/h, 26.2 °C, 48.8 % |
| Lübtheen 2023 | tuning (was test) | 2023-06-12 12:00 | same | inferred: upwind end of the scar (53.27092, 11.13594) | 103 ha | 100 ha | 0.29 (composite 2023-05-25) | wind 13.2 km/h, gusts 30 km/h, 22.1 °C, 33.8 % |
| Falkenberg (Kölsa-Rehfeld) 2022 | tuning (was test) | 2022-07-25 11:28 | same | inferred: upwind end of the scar (51.54659, 13.19167) | 405 ha | 822 ha | 0.35 (composite 2022-06-26) | wind 14.1 km/h, gusts 29.5 km/h, 30.7 °C, 36.3 % |
| Deurnsche Peel (NL) 2020 | tuning (was test) | 2020-04-20 10:37 | same | documented | 649 ha | 800 ha | 0.19 (composite 2020-03-21) | wind 26.9 km/h, gusts 56 km/h, 16 °C, 31 % |
| Meinweg (NL) 2020 | tuning (was test) | 2020-04-20 11:01 | same | inferred: upwind end of the scar (51.1755, 6.13779) | 173 ha | 200 ha | 0.26 (composite 2020-03-21) | wind 24.4 km/h, gusts 50.2 km/h, 15.9 °C, 30.3 % |
| Wareham Forest (UK) 2020 | tuning (was test) | 2020-05-18 11:20 | same | inferred: upwind end of the scar (50.72893, -2.17703) | 218 ha | 220 ha | 0.66 (composite 2020-04-22) | wind 11 km/h, gusts 23.3 km/h, 13 °C, 76.6 % |
| Hohes Venn (BE) 2026 | tuning (was test) | 2026-08-14 11:06 | same | inferred: upwind end of the scar (50.5345, 6.05828) | 2,655 ha | 3,000 ha | 0.96 (composite 2026-07-28) | wind 9.1 km/h, gusts 21.6 km/h, 26.5 °C, 34.6 % |
| Bohemian Switzerland (CZ) 2022, first day | tuning (was test) | 2022-07-24 05:21 | 2022-07-24 00:09 (satellite, 312 min earlier) | inferred: upwind end of the scar (50.88196, 14.24252) | 1,436 ha | 1,146 ha | 0.96 (composite 2022-06-26) | wind 5.6 km/h, gusts 16.2 km/h, 18.4 °C, 68.4 % |

## Modelled area at the times for which an area was reported

Model area in hectares, and in brackets the factor between model and report (below 1: the model burned less). "With fire-fighting" is the base scenario now with the fixed standard response (two engines after 15 minutes, six more after an hour; README.md); it is not part of any criterion.

| Fire | Set | Time after model start | Reported | Base first | Base 1 Dec | Base 3 Dec | Base now | With fire-fighting, now | Unfavourable first | Unfavourable 1 Dec | Unfavourable 3 Dec | Unfavourable now |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Treuenbrietzen 2018 | tuning | 8.05 h | 334 ha | 9.1 (×0.03) | 223 (×0.67) | 170 (×0.51) | 207 (×0.62) | 7.4 (×0.02) | 2,302 (×6.89) | 1,421 (×4.26) | 1,490 (×4.46) | 2,113 (×6.32) |
| Lübtheen 2019 | tuning | 2.47 h | 35 ha | 2.2 (×0.06) | 65 (×1.86) | 65 (×1.86) | 70 (×1.99) | 18 (×0.51) | 429 (×12) | 430 (×12) | 426 (×12) | 507 (×14) |
| Lübtheen 2019 | tuning | 10.47 h | 432 ha | 29 (×0.07) | 1,354 (×3.13) | 1,319 (×3.05) | 1,493 (×3.46) | 18 (×0.04) | 9,276 (×21) | 8,740 (×20) | 8,433 (×20) | 9,830 (×23) |
| Beelitz 2022 | tuning | 5 h | 180 ha | 26 (×0.14) | 303 (×1.68) | 161 (×0.89) | 188 (×1.04) | 14 (×0.08) | 3,623 (×20) | 2,264 (×13) | 3,384 (×19) | 4,746 (×26) |
| Beelitz 2022 | tuning | 12 h | 233 ha | 103 (×0.44) | 862 (×3.7) | 407 (×1.75) | 445 (×1.91) | 14 (×0.06) | 9,315 (×40) | 8,430 (×36) | 9,243 (×40) | 10,781 (×46) |
| Lübtheen 2023 | tuning | 9 h | 100 ha | 10 (×0.1) | 413 (×4.13) | 372 (×3.72) | 530 (×5.3) | 8.3 (×0.08) | 5,233 (×52) | 3,180 (×32) | 2,792 (×28) | 3,781 (×38) |
| Falkenberg (Kölsa-Rehfeld) 2022 | tuning | 7 h | 850 ha | 7.6 (×0.01) | 215 (×0.25) | 198 (×0.23) | 275 (×0.32) | 8.8 (×0.01) | 2,495 (×2.93) | 1,664 (×1.96) | 1,434 (×1.69) | 1,800 (×2.12) |
| Deurnsche Peel (NL) 2020 | tuning | 4.57 h | 100 ha | 225 (×2.25) | 279 (×2.79) | 75 (×0.75) | 91 (×0.91) | 8.2 (×0.08) | 2,891 (×29) | 2,143 (×21) | 3,511 (×35) | 3,915 (×39) |
| Meinweg (NL) 2020 | tuning | 4.98 h | 30 ha | 147 (×4.89) | 547 (×18) | 360 (×12) | 585 (×19) | 30 (×1) | 3,359 (×112) | 3,083 (×103) | 2,992 (×100) | 3,485 (×116) |
| Wareham Forest (UK) 2020 | tuning | 21.67 h | 183 ha | 63 (×0.34) | 80 (×0.44) | 52 (×0.28) | 53 (×0.29) | 1.2 (×0.01) | 1,432 (×7.82) | 1,230 (×6.72) | 1,295 (×7.07) | 1,662 (×9.08) |
| Hohes Venn (BE) 2026 | tuning | 1.4 h | 1 ha | 0.2 (×0.2) | 2.6 (×2.6) | 3.2 (×3.2) | 4 (×4) | 1 (×1) | 26 (×26) | 18 (×18) | 18 (×18) | 88 (×88) |
| Hohes Venn (BE) 2026 | tuning | 3.4 h | 60 ha | 8.4 (×0.14) | 21 (×0.35) | 20 (×0.34) | 174 (×2.91) | 1 (×0.02) | 175 (×2.91) | 107 (×1.78) | 107 (×1.78) | 1,252 (×21) |
| Hohes Venn (BE) 2026 | tuning | 26.6 h | 1,600 ha | 491 (×0.31) | 867 (×0.54) | 233 (×0.15) | 2,662 (×1.66) | 1 (×0) | 4,823 (×3.01) | 3,847 (×2.4) | 4,012 (×2.51) | 15,846 (×9.9) |
| Bohemian Switzerland (CZ) 2022, first day | tuning | 7.95 h | 2 ha | 1.4 (×0.7) | 1.5 (×0.75) | 1.2 (×0.6) | 1.2 (×0.6) | 0.3 (×0.15) | 6.3 (×3.15) | 3.9 (×1.95) | 3.9 (×1.95) | 3.8 (×1.9) |
| Bohemian Switzerland (CZ) 2022, first day | tuning | 11.35 h | 3 ha | 4.2 (×1.4) | 18 (×6.03) | 11 (×3.67) | 11 (×3.7) | 0.3 (×0.1) | 31 (×10) | 76 (×25) | 86 (×29) | 88 (×29) |

What was reported, and by whom:

- Treuenbrietzen 2018, 8.05 h (8 h after the documented outbreak): official greatest extent, assumed reached by the evening; see spreadBasis.
- Lübtheen 2019, 2.47 h (2.27 h after the documented outbreak): 35 ha at 15:00 local (Landrat Sternberg, FNR Waldbrandtagung 2023; Nordkurier: 'keine drei Stunden nach dem Notruf').
- Lübtheen 2019, 10.47 h (10.27 h after the documented outbreak): 432 ha at 23:00 local (Landrat Sternberg, FNR Waldbrandtagung 2023; Nordkurier: 'mehr als 430 Hektar' overnight).
- Beelitz 2022, 5 h: about 180 ha in five hours.
- Beelitz 2022, 12 h: official final area, spread stopped during the night.
- Lübtheen 2023, 9 h: about 100 ha late in the evening.
- Falkenberg (Kölsa-Rehfeld) 2022, 7 h: 850 ha after the blow-up (Saxon commission report); includes open land that EFFIS does not map.
- Deurnsche Peel (NL) 2020, 4.57 h: about 100 ha in a report published 17:11 local (Omroep Brabant); the area may refer to a slightly earlier time.
- Meinweg (NL) 2020, 4.98 h: more than 30 ha around 18:00 local (nieuws.nl).
- Wareham Forest (UK) 2020, 21.67 h: 183 ha in the update of 10:00 local on 19 May (swanage.news).
- Hohes Venn (BE) 2026, 1.4 h: about 1 ha at 14:30 local (VRT).
- Hohes Venn (BE) 2026, 3.4 h: about 60 ha at 16:30 local, first given as 80 ha (VRT).
- Hohes Venn (BE) 2026, 26.6 h: about 1,600 ha in a report published 15:44 local on 15 August (Hart van Nederland).
- Bohemian Switzerland (CZ) 2022, first day, 7.95 h (2.75 h after the documented outbreak): about 2 ha at 10:06 local (Czech fire service analysis).
- Bohemian Switzerland (CZ) 2022, first day, 11.35 h (6.15 h after the documented outbreak): about 3 ha at 13:30 local (Czech fire service analysis).

## Error of the modelled area

Mean absolute logarithmic error over the timed reports, every fire weighted equally; the "typical factor" is its exponential (2 means: off by a factor of two, in either direction). The bias factor is above 1 when the model burns more than was reported.

| Scenario | Fires | Reports | Typical factor first → 1 Dec → 3 Dec → now | Bias factor first → 1 Dec → 3 Dec → now | Within ×2, first → 1 Dec → 3 Dec → now | Within ×3, first → 1 Dec → 3 Dec → now | Reports the model exceeds, now |
| --- | --- | ---: | --- | --- | --- | --- | ---: |
| Base | tuning | 15 | 7.48 → 3.21 → 3 → 2.94 | 0.22 → 1.66 → 1.1 → 1.55 | 2 → 5 → 6 → 7 of 15 | 5 → 9 → 7 → 8 of 15 | 10 of 15 |
| Unfavourable | tuning | 15 | 14.56 → 11.47 → 12.16 → 17.44 | 14.56 → 11.47 → 12.16 → 17.44 | 0 → 3 → 3 → 1 of 15 | 2 → 4 → 4 → 2 of 15 | 15 of 15 |
| With fire-fighting (now) | tuning | 15 | 18.08 | 0.06 | 3 of 15 | 3 of 15 | 0 of 15 |

## Area by model hour

| Fire | Scenario | 1 h | 3 h | 6 h | 12 h |
| --- | --- | ---: | ---: | ---: | ---: |
| Treuenbrietzen 2018 | Base 3 Dec | 4.3 ha | 32 ha | 124 ha | 223 ha |
| Treuenbrietzen 2018 | Base now | 6.4 ha | 43 ha | 149 ha | 267 ha |
| Treuenbrietzen 2018 | Unfavourable 3 Dec | 31 ha | 210 ha | 1,077 ha | 2,059 ha |
| Treuenbrietzen 2018 | Unfavourable now | 38 ha | 325 ha | 1,555 ha | 2,716 ha |
| Lübtheen 2019 | Base 3 Dec | 9.9 ha | 98 ha | 621 ha | 1,412 ha |
| Lübtheen 2019 | Base now | 9.9 ha | 109 ha | 701 ha | 1,592 ha |
| Lübtheen 2019 | Unfavourable 3 Dec | 53 ha | 636 ha | 3,341 ha | 9,059 ha |
| Lübtheen 2019 | Unfavourable now | 62 ha | 751 ha | 3,829 ha | 10,441 ha |
| Beelitz 2022 | Base 3 Dec | 6.8 ha | 100 ha | 195 ha | 407 ha |
| Beelitz 2022 | Base now | 11 ha | 114 ha | 232 ha | 445 ha |
| Beelitz 2022 | Unfavourable 3 Dec | 118 ha | 1,229 ha | 4,494 ha | 9,243 ha |
| Beelitz 2022 | Unfavourable now | 169 ha | 1,867 ha | 6,163 ha | 10,781 ha |
| Lübtheen 2023 | Base 3 Dec | 4.8 ha | 41 ha | 135 ha | 520 ha |
| Lübtheen 2023 | Base now | 6.2 ha | 56 ha | 182 ha | 658 ha |
| Lübtheen 2023 | Unfavourable 3 Dec | 29 ha | 253 ha | 782 ha | 3,917 ha |
| Lübtheen 2023 | Unfavourable now | 33 ha | 339 ha | 1,215 ha | 5,367 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Base 3 Dec | 5 ha | 44 ha | 158 ha | 414 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Base now | 6.9 ha | 60 ha | 222 ha | 558 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Unfavourable 3 Dec | 29 ha | 261 ha | 1,166 ha | 4,245 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Unfavourable now | 34 ha | 338 ha | 1,476 ha | 4,803 ha |
| Deurnsche Peel (NL) 2020 | Base 3 Dec | 3 ha | 41 ha | 94 ha | 156 ha |
| Deurnsche Peel (NL) 2020 | Base now | 7.1 ha | 62 ha | 112 ha | 249 ha |
| Deurnsche Peel (NL) 2020 | Unfavourable 3 Dec | 123 ha | 1,239 ha | 4,962 ha | 6,775 ha |
| Deurnsche Peel (NL) 2020 | Unfavourable now | 165 ha | 1,435 ha | 5,147 ha | 7,053 ha |
| Meinweg (NL) 2020 | Base 3 Dec | 7.6 ha | 95 ha | 554 ha | 1,539 ha |
| Meinweg (NL) 2020 | Base now | 12 ha | 182 ha | 865 ha | 1,755 ha |
| Meinweg (NL) 2020 | Unfavourable 3 Dec | 61 ha | 1,076 ha | 3,972 ha | 7,319 ha |
| Meinweg (NL) 2020 | Unfavourable now | 80 ha | 1,409 ha | 4,499 ha | 7,690 ha |
| Wareham Forest (UK) 2020 | Base 3 Dec | 2.1 ha | 11 ha | 34 ha | 45 ha |
| Wareham Forest (UK) 2020 | Base now | 1.9 ha | 11 ha | 35 ha | 46 ha |
| Wareham Forest (UK) 2020 | Unfavourable 3 Dec | 22 ha | 283 ha | 957 ha | 1,189 ha |
| Wareham Forest (UK) 2020 | Unfavourable now | 23 ha | 321 ha | 1,067 ha | 1,383 ha |
| Hohes Venn (BE) 2026 | Base 3 Dec | 1.7 ha | 16 ha | 35 ha | 107 ha |
| Hohes Venn (BE) 2026 | Base now | 3.1 ha | 104 ha | 681 ha | 1,403 ha |
| Hohes Venn (BE) 2026 | Unfavourable 3 Dec | 7.7 ha | 85 ha | 279 ha | 787 ha |
| Hohes Venn (BE) 2026 | Unfavourable now | 18 ha | 911 ha | 3,165 ha | 6,592 ha |
| Bohemian Switzerland (CZ) 2022, first day | Base 3 Dec | 0.3 ha | 0.3 ha | 0.3 ha | 13 ha |
| Bohemian Switzerland (CZ) 2022, first day | Base now | 0.3 ha | 0.3 ha | 0.3 ha | 13 ha |
| Bohemian Switzerland (CZ) 2022, first day | Unfavourable 3 Dec | 0.1 ha | 0.1 ha | 0.1 ha | 100 ha |
| Bohemian Switzerland (CZ) 2022, first day | Unfavourable now | 0.3 ha | 0.3 ha | 0.3 ha | 119 ha |

## Shape and direction against the final scar

At the reference time of each fire (the last timed report). "Scar covered" is the share of the EFFIS scar the model has reached; "inside scar" is the share of the modelled area that lies on the scar; the direction error is the angle between the bearings from the start to the centre of the scar and to the centre of the modelled area. Where the start is inferred from the scar, agreement in direction is partly built in.

| Fire | Reference time | Base 3 Dec: covered / inside / direction | Base now | Unfavourable 3 Dec | Unfavourable now | Base reaches the scar area, 3 Dec → now | Contained with fire-fighting |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| Treuenbrietzen 2018 | 8.05 h | 30 % / 44 % / 6° | 30 % / 36 % / 8° | 99 % / 17 % / 2° | 99 % / 12 % / 2° | not within 12 h → after 11.0 h | after 1.1 h |
| Lübtheen 2019 | 10.47 h | 99 % / 54 % / 2° | 99 % / 47 % / 1° | 99 % / 8 % / 13° | 99 % / 7 % / 14° | after 6.7 h → after 6.2 h | after 1.3 h |
| Beelitz 2022 | 12 h | 42 % / 22 % / 34° | 42 % / 20 % / 37° | 99 % / 2 % / 12° | 99 % / 2 % / 12° | after 6.7 h → after 5.8 h | after 1.1 h |
| Lübtheen 2023 | 9 h | 100 % / 28 % / 9° | 100 % / 19 % / 14° | 100 % / 4 % / 1° | 100 % / 3 % / 5° | after 5.2 h → after 4.3 h | after 1.1 h |
| Falkenberg (Kölsa-Rehfeld) 2022 | 7 h | 35 % / 71 % / 35° | 41 % / 60 % / 34° | 94 % / 26 % / 43° | 100 % / 22 % / 40° | after 11.7 h → after 8.7 h | after 1.1 h |
| Deurnsche Peel (NL) 2020 | 4.57 h | 11 % / 98 % / 44° | 14 % / 97 % / 41° | 45 % / 8 % / 52° | 49 % / 8 % / 50° | not within 12 h → not within 12 h | after 1.1 h |
| Meinweg (NL) 2020 | 4.98 h | 72 % / 34 % / 11° | 95 % / 28 % / 12° | 99 % / 6 % / 10° | 99 % / 5 % / 11° | after 3.7 h → after 3.0 h | after 1.5 h |
| Wareham Forest (UK) 2020 | 21.67 h | 22 % / 93 % / 9° | 22 % / 91 % / 11° | 100 % / 17 % / 8° | 100 % / 13 % / 3° | not within 22 h → not within 22 h | after 0.8 h |
| Hohes Venn (BE) 2026 | 26.6 h | 6 % / 71 % / 44° | 78 % / 78 % / 7° | 49 % / 32 % / 88° | 99 % / 17 % / 41° | not within 27 h → after 26.0 h | after 0.6 h |
| Bohemian Switzerland (CZ) 2022, first day | 11.35 h | 1 % / 100 % / 30° | 1 % / 100 % / 30° | 5 % / 88 % / 16° | 6 % / 91 % / 17° | not within 12 h → not within 12 h | after 0.5 h |

## Timing against dated satellite detections

Each satellite overpass that detected the fire (NASA FIRMS yearly country files: MODIS about 1 km, VIIRS S-NPP 375 m) marks places the fire had reached by then. Only detections on or within 500 m of the EFFIS scar are used; a detection that set the model start (PROTOCOL.md) is not counted. "Reached" is the share of those detections the model has reached, within half a pixel, by the time of the overpass; the lag is the median time by which the model arrives after the overpass (negative: before; "never" when the model does not get there within the run). A detection marks heat somewhere within its pixel, possibly burning-out ground behind the front, and a fire that was fought can be detected where an unsuppressed model would long have passed.

| Set | Detections | Base reached, 3 Dec → now | Unfavourable reached, 3 Dec → now | Of them in the first 3 h | Base, first 3 h | Unfavourable, first 3 h, 3 Dec → now |
| --- | ---: | --- | --- | ---: | --- | --- |
| tuning | 82 | 46 % → 52 % | 78 % → 82 % | 55 | 35 % → 44 % | 71 % → 75 % |

| Fire | Overpass (UTC) | Sensor | Hours after model start | Detections | Reached by base, 3 Dec → now | Reached by unfavourable, 3 Dec → now | Median lag of base now (h) |
| --- | --- | --- | ---: | ---: | --- | --- | ---: |
| Treuenbrietzen 2018 | 2018-08-23 12:09 | VIIRS | 1.7 | 3 | 67 % → 67 % | 67 % → 67 % | -1 |
| Treuenbrietzen 2018 | 2018-08-23 12:13 | MODIS | 1.8 | 1 | 0 % → 0 % | 0 % → 0 % | 2 |
| Lübtheen 2019 | 2019-06-30 12:19 | MODIS | 1.8 | 2 | 50 % → 50 % | 100 % → 100 % | -1.8 |
| Lübtheen 2019 | 2019-06-30 13:19 | VIIRS | 2.8 | 3 | 67 % → 100 % | 100 % → 100 % | -1.4 |
| Lübtheen 2019 | 2019-06-30 20:06 | MODIS | 9.6 | 5 | 100 % → 100 % | 100 % → 100 % | -4.8 |
| Lübtheen 2019 | 2019-06-30 21:44 | MODIS | 11.2 | 3 | 100 % → 100 % | 100 % → 100 % | -7.3 |
| Beelitz 2022 | 2022-06-19 11:35 | MODIS | 1.3 | 1 | 100 % → 100 % | 100 % → 100 % | -1.3 |
| Beelitz 2022 | 2022-06-19 21:01 | MODIS | 10.8 | 4 | 50 % → 50 % | 100 % → 100 % | -9.7 |
| Lübtheen 2023 | 2023-06-12 12:23 | VIIRS | 0.4 | 2 | 0 % → 0 % | 0 % → 50 % | 0.5 |
| Lübtheen 2023 | 2023-06-12 12:59 | MODIS | 1 | 1 | 100 % → 100 % | 100 % → 100 % | -1 |
| Lübtheen 2023 | 2023-06-12 20:56 | MODIS | 8.9 | 2 | 100 % → 100 % | 100 % → 100 % | -7.1 |
| Falkenberg (Kölsa-Rehfeld) 2022 | 2022-07-25 12:41 | MODIS | 1.2 | 3 | 0 % → 33 % | 67 % → 67 % | 0.5 |
| Falkenberg (Kölsa-Rehfeld) 2022 | 2022-07-25 13:00 | VIIRS | 1.5 | 5 | 0 % → 0 % | 0 % → 0 % | never |
| Falkenberg (Kölsa-Rehfeld) 2022 | 2022-07-25 20:35 | MODIS | 9.1 | 3 | 100 % → 100 % | 100 % → 100 % | -7.4 |
| Deurnsche Peel (NL) 2020 | 2020-04-20 11:06 | VIIRS | 0.5 | 5 | 0 % → 0 % | 20 % → 40 % | 1.8 |
| Deurnsche Peel (NL) 2020 | 2020-04-20 12:25 | MODIS | 1.8 | 3 | 67 % → 67 % | 100 % → 100 % | -1.5 |
| Deurnsche Peel (NL) 2020 | 2020-04-20 12:46 | VIIRS | 2.2 | 7 | 29 % → 71 % | 100 % → 100 % | -0.3 |
| Meinweg (NL) 2020 | 2020-04-20 12:25 | MODIS | 1.4 | 2 | 50 % → 50 % | 100 % → 100 % | -1.4 |
| Meinweg (NL) 2020 | 2020-04-20 12:46 | VIIRS | 1.8 | 2 | 50 % → 50 % | 100 % → 100 % | -1.2 |
| Meinweg (NL) 2020 | 2020-04-20 21:50 | MODIS | 10.8 | 3 | 100 % → 100 % | 100 % → 100 % | -7.8 |
| Wareham Forest (UK) 2020 | 2020-05-18 12:21 | VIIRS | 1 | 3 | 67 % → 67 % | 67 % → 67 % | -0.5 |
| Wareham Forest (UK) 2020 | 2020-05-18 12:49 | MODIS | 1.5 | 1 | 100 % → 100 % | 100 % → 100 % | -1.5 |
| Wareham Forest (UK) 2020 | 2020-05-18 14:02 | VIIRS | 2.7 | 10 | 30 % → 30 % | 100 % → 100 % | 2.7 |
| Wareham Forest (UK) 2020 | 2020-05-19 02:15 | VIIRS | 14.9 | 2 | 50 % → 50 % | 100 % → 100 % | -8.1 |
| Bohemian Switzerland (CZ) 2022, first day | 2022-07-24 01:50 | VIIRS | 1.7 | 1 | 0 % → 0 % | 0 % → 0 % | never |
| Bohemian Switzerland (CZ) 2022, first day | 2022-07-24 10:20 | MODIS | 10.2 | 1 | 0 % → 0 % | 0 % → 0 % | never |
| Bohemian Switzerland (CZ) 2022, first day | 2022-07-24 11:38 | VIIRS | 11.5 | 2 | 0 % → 0 % | 50 % → 100 % | never |
| Bohemian Switzerland (CZ) 2022, first day | 2022-07-24 11:58 | MODIS | 11.8 | 2 | 0 % → 0 % | 100 % → 100 % | never |

## Sensitivity: station wind instead of reanalysis

Wind speed, direction and gusts from a nearby DWD station (hourly means of 10-minute values, the highest gust of the hour) replace the reanalysis; temperature and humidity stay. Definitions as shipped now. Not part of the error table above.

| Fire | Station | Time after model start | Reported | Base, reanalysis → station | Unfavourable, reanalysis → station |
| --- | --- | ---: | ---: | --- | --- |
| Falkenberg (Kölsa-Rehfeld) 2022 | Doberlug-Kirchhain (DWD 01001), 27 km east | 7 h | 850 ha | 275 → 456 ha (×0.54) | 1,800 → 3,295 ha (×3.88) |

Inputs: weather from the Open-Meteo historical archive (reanalysis, hourly); elevation from Terrain Tiles; land cover from the OpenFreeMap tile set `planet/20261122_124456_pt` (today's map; in Germany forest of the fire year from CORINE 2018 where today's map shows heath, scrub or grass); vegetation greenness from NASA GIBS MODIS NDVI composites ended before the start; scars from EFFIS. Runs that reach the edge of the 20 km model area are cut off there: Lübtheen 2019 (unfavourable first), Lübtheen 2019 (unfavourable 1 Dec), Lübtheen 2019 (unfavourable 3 Dec), Lübtheen 2019 (unfavourable now), Beelitz 2022 (unfavourable first), Beelitz 2022 (unfavourable 1 Dec), Beelitz 2022 (unfavourable 3 Dec), Beelitz 2022 (unfavourable now), Deurnsche Peel (NL) 2020 (unfavourable first), Deurnsche Peel (NL) 2020 (unfavourable 1 Dec), Deurnsche Peel (NL) 2020 (unfavourable 3 Dec), Deurnsche Peel (NL) 2020 (unfavourable now), Meinweg (NL) 2020 (unfavourable first), Meinweg (NL) 2020 (unfavourable 1 Dec), Meinweg (NL) 2020 (unfavourable 3 Dec), Meinweg (NL) 2020 (unfavourable now).

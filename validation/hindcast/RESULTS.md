# Hindcast results

Generated 2026-12-02 by `node validation/hindcast/run.cjs`; do not edit by hand. Method, sources and limits are in [README.md](README.md), the discussion in [VALIDATION.md](../../VALIDATION.md).

Every figure compares the **unsuppressed** model with a fire that was fought, at least in part. Three generations of scenario definitions are shown: **first** as first published with the spread model (commit 2de19a1), **1 Dec** as shipped on 1 December 2026 after the first comparison (commit 2ce9ce1: conifer forest as fuel model 2), and **now** as shipped (roads, railways and watercourses as barriers by width; spotting across gaps in the unfavourable scenario). The *tuning* fires were used to choose the 1 December definitions; the *test* fires were looked at only afterwards and were not used to choose anything.

## Fires

| Fire | Set | Start (UTC) | Start location | EFFIS scar | Official area | Weather over the run (reanalysis) |
| --- | --- | --- | --- | ---: | ---: | --- |
| Treuenbrietzen 2018 | tuning | 2018-08-23 10:30 | inferred: upwind end of the scar (52.03511, 12.91031) | 251 ha | 334 ha | wind 10.6 km/h, gusts 27.2 km/h, 29.1 °C, 36.9 % |
| Lübtheen 2019 | tuning | 2019-06-30 10:44 | inferred: upwind end of the scar (53.26924, 11.12434) | 715 ha | 950 ha | wind 20.2 km/h, gusts 45.6 km/h, 28 °C, 43.3 % |
| Beelitz 2022 | tuning | 2022-06-19 10:15 | inferred: upwind end of the scar (52.27229, 12.94624) | 220 ha | 233 ha | wind 19.2 km/h, gusts 42.8 km/h, 26.2 °C, 48.8 % |
| Lübtheen 2023 | test | 2023-06-12 12:00 | inferred: upwind end of the scar (53.27092, 11.13594) | 103 ha | 100 ha | wind 13.2 km/h, gusts 30 km/h, 22.1 °C, 33.8 % |
| Falkenberg (Kölsa-Rehfeld) 2022 | test | 2022-07-25 11:28 | inferred: upwind end of the scar (51.54659, 13.19167) | 405 ha | 822 ha | wind 14.1 km/h, gusts 29.5 km/h, 30.7 °C, 36.3 % |
| Deurnsche Peel (NL) 2020 | test | 2020-04-20 10:37 | documented | 649 ha | 800 ha | wind 26.9 km/h, gusts 56 km/h, 16 °C, 31 % |
| Meinweg (NL) 2020 | test | 2020-04-20 11:01 | inferred: upwind end of the scar (51.1755, 6.13779) | 173 ha | 200 ha | wind 24.4 km/h, gusts 50.2 km/h, 15.9 °C, 30.3 % |
| Wareham Forest (UK) 2020 | test | 2020-05-18 11:20 | inferred: upwind end of the scar (50.72893, -2.17703) | 218 ha | 220 ha | wind 11 km/h, gusts 23.3 km/h, 13 °C, 76.6 % |
| Hohes Venn (BE) 2026 | test | 2026-08-14 11:06 | inferred: upwind end of the scar (50.5345, 6.05828) | 2,655 ha | 3,000 ha | wind 9.1 km/h, gusts 21.6 km/h, 26.5 °C, 34.6 % |
| Bohemian Switzerland (CZ) 2022, first day | test | 2022-07-24 05:21 | inferred: upwind end of the scar (50.88286, 14.24394) | 1,436 ha | 1,146 ha | wind 6 km/h, gusts 18.8 km/h, 23.4 °C, 44.1 % |

## Modelled area at the times for which an area was reported

Model area in hectares, and in brackets the factor between model and report. A factor below 1 means the model burned less than was reported.

| Fire | Set | Time after start | Reported | Base first | Base 1 Dec | Base now | Unfavourable first | Unfavourable 1 Dec | Unfavourable now |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Treuenbrietzen 2018 | tuning | 8 h | 334 ha | 9.1 (×0.03) | 223 (×0.67) | 169 (×0.51) | 2,299 (×6.88) | 1,415 (×4.24) | 1,500 (×4.49) |
| Lübtheen 2019 | tuning | 2.27 h | 35 ha | 2.1 (×0.06) | 55 (×1.57) | 55 (×1.57) | 336 (×9.6) | 345 (×9.87) | 371 (×11) |
| Lübtheen 2019 | tuning | 10.27 h | 432 ha | 28 (×0.06) | 1,336 (×3.09) | 1,331 (×3.08) | 9,222 (×21) | 8,609 (×20) | 8,827 (×20) |
| Beelitz 2022 | tuning | 5 h | 180 ha | 26 (×0.14) | 303 (×1.68) | 179 (×0.99) | 3,623 (×20) | 2,264 (×13) | 3,526 (×20) |
| Beelitz 2022 | tuning | 12 h | 233 ha | 103 (×0.44) | 862 (×3.7) | 446 (×1.92) | 9,315 (×40) | 8,430 (×36) | 9,619 (×41) |
| Lübtheen 2023 | test | 9 h | 100 ha | 10 (×0.1) | 413 (×4.13) | 391 (×3.91) | 5,233 (×52) | 3,180 (×32) | 3,031 (×30) |
| Falkenberg (Kölsa-Rehfeld) 2022 | test | 7 h | 850 ha | 7.6 (×0.01) | 215 (×0.25) | 200 (×0.24) | 2,495 (×2.93) | 1,664 (×1.96) | 1,450 (×1.71) |
| Deurnsche Peel (NL) 2020 | test | 4.57 h | 100 ha | 225 (×2.25) | 279 (×2.79) | 75 (×0.75) | 2,891 (×29) | 2,143 (×21) | 3,511 (×35) |
| Meinweg (NL) 2020 | test | 4.98 h | 30 ha | 147 (×4.89) | 547 (×18) | 480 (×16) | 3,359 (×112) | 3,083 (×103) | 3,286 (×110) |
| Wareham Forest (UK) 2020 | test | 21.67 h | 183 ha | 63 (×0.34) | 80 (×0.44) | 52 (×0.28) | 1,432 (×7.82) | 1,230 (×6.72) | 1,295 (×7.07) |
| Hohes Venn (BE) 2026 | test | 1.4 h | 1 ha | 0.2 (×0.2) | 2.6 (×2.6) | 3.2 (×3.2) | 26 (×26) | 18 (×18) | 18 (×18) |
| Hohes Venn (BE) 2026 | test | 3.4 h | 60 ha | 8.4 (×0.14) | 21 (×0.35) | 20 (×0.34) | 175 (×2.91) | 107 (×1.78) | 107 (×1.78) |
| Hohes Venn (BE) 2026 | test | 26.6 h | 1,600 ha | 491 (×0.31) | 867 (×0.54) | 233 (×0.15) | 4,823 (×3.01) | 3,847 (×2.4) | 4,012 (×2.51) |
| Bohemian Switzerland (CZ) 2022, first day | test | 2.75 h | 2 ha | 0.8 (×0.4) | 1.2 (×0.6) | 1.3 (×0.65) | 2.5 (×1.25) | 2.7 (×1.35) | 3.6 (×1.8) |
| Bohemian Switzerland (CZ) 2022, first day | test | 6.15 h | 3 ha | 3.4 (×1.13) | 19 (×6.3) | 7.6 (×2.53) | 17 (×5.8) | 76 (×25) | 76 (×25) |

What was reported, and by whom:

- Treuenbrietzen 2018, 8 h: official greatest extent, assumed reached by the evening; see spreadBasis.
- Lübtheen 2019, 2.27 h: 35 ha at 15:00 local (Landrat Sternberg, FNR Waldbrandtagung 2023; Nordkurier: 'keine drei Stunden nach dem Notruf').
- Lübtheen 2019, 10.27 h: 432 ha at 23:00 local (Landrat Sternberg, FNR Waldbrandtagung 2023; Nordkurier: 'mehr als 430 Hektar' overnight).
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
- Bohemian Switzerland (CZ) 2022, first day, 2.75 h: about 2 ha at 10:06 local (Czech fire service analysis).
- Bohemian Switzerland (CZ) 2022, first day, 6.15 h: about 3 ha at 13:30 local (Czech fire service analysis).

## Error of the modelled area

Mean absolute logarithmic error over the timed reports, every fire weighted equally; the "typical factor" is its exponential (2 means: off by a factor of two, in either direction). The bias factor is above 1 when the model burns more than was reported.

| Scenario | Fires | Reports | Typical factor first → 1 Dec → now | Bias factor first → 1 Dec → now | Reports within a factor of 3, first → 1 Dec → now | Reports the model exceeds, now |
| --- | --- | ---: | --- | --- | --- | ---: |
| Base | tuning | 5 | 13.28 → 2.02 → 1.82 | 0.08 → 1.54 → 1.15 | 1 → 3 → 4 of 5 | 3 of 5 |
| Base | test | 10 | 6.02 → 3.94 → 3.72 | 0.34 → 1.67 → 1.12 | 4 → 6 → 4 of 10 | 4 of 10 |
| Unfavourable | tuning | 5 | 14.09 → 10.82 → 12.34 | 14.09 → 10.82 → 12.34 | 0 → 0 → 0 of 5 | 5 of 5 |
| Unfavourable | test | 10 | 13.03 → 11.26 → 12.23 | 13.03 → 11.26 → 12.23 | 3 → 4 → 4 of 10 | 10 of 10 |

## Area by model hour

| Fire | Scenario | 1 h | 3 h | 6 h | 12 h |
| --- | --- | ---: | ---: | ---: | ---: |
| Treuenbrietzen 2018 | Base first | 0.6 ha | 1.9 ha | 6.5 ha | 15 ha |
| Treuenbrietzen 2018 | Base 1 Dec | 4.1 ha | 33 ha | 151 ha | 320 ha |
| Treuenbrietzen 2018 | Base now | 4.3 ha | 32 ha | 124 ha | 223 ha |
| Treuenbrietzen 2018 | Unfavourable first | 38 ha | 309 ha | 1,618 ha | 2,998 ha |
| Treuenbrietzen 2018 | Unfavourable 1 Dec | 31 ha | 206 ha | 1,014 ha | 2,041 ha |
| Treuenbrietzen 2018 | Unfavourable now | 31 ha | 211 ha | 1,076 ha | 2,105 ha |
| Lübtheen 2019 | Base first | 0.6 ha | 3.4 ha | 13 ha | 32 ha |
| Lübtheen 2019 | Base 1 Dec | 9.9 ha | 98 ha | 643 ha | 1,442 ha |
| Lübtheen 2019 | Base now | 9.9 ha | 98 ha | 643 ha | 1,436 ha |
| Lübtheen 2019 | Unfavourable first | 50 ha | 665 ha | 3,386 ha | 9,580 ha |
| Lübtheen 2019 | Unfavourable 1 Dec | 53 ha | 656 ha | 3,414 ha | 9,317 ha |
| Lübtheen 2019 | Unfavourable now | 53 ha | 681 ha | 3,540 ha | 9,490 ha |
| Beelitz 2022 | Base first | 0.9 ha | 5.7 ha | 38 ha | 103 ha |
| Beelitz 2022 | Base 1 Dec | 7.5 ha | 129 ha | 391 ha | 862 ha |
| Beelitz 2022 | Base now | 4.7 ha | 98 ha | 224 ha | 446 ha |
| Beelitz 2022 | Unfavourable first | 61 ha | 734 ha | 5,216 ha | 9,315 ha |
| Beelitz 2022 | Unfavourable 1 Dec | 55 ha | 754 ha | 3,250 ha | 8,430 ha |
| Beelitz 2022 | Unfavourable now | 119 ha | 1,269 ha | 4,666 ha | 9,619 ha |
| Lübtheen 2023 | Base first | 0.6 ha | 1.3 ha | 4.6 ha | 18 ha |
| Lübtheen 2023 | Base 1 Dec | 4.2 ha | 38 ha | 138 ha | 686 ha |
| Lübtheen 2023 | Base now | 4.9 ha | 39 ha | 140 ha | 531 ha |
| Lübtheen 2023 | Unfavourable first | 35 ha | 328 ha | 1,633 ha | 6,487 ha |
| Lübtheen 2023 | Unfavourable 1 Dec | 31 ha | 275 ha | 930 ha | 4,620 ha |
| Lübtheen 2023 | Unfavourable now | 31 ha | 277 ha | 909 ha | 4,262 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Base first | 0.6 ha | 2.5 ha | 6.3 ha | 22 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Base 1 Dec | 6.1 ha | 45 ha | 164 ha | 810 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Base now | 5 ha | 44 ha | 159 ha | 418 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Unfavourable first | 31 ha | 353 ha | 2,132 ha | 7,210 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Unfavourable 1 Dec | 29 ha | 263 ha | 1,312 ha | 4,541 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Unfavourable now | 29 ha | 263 ha | 1,182 ha | 4,257 ha |
| Deurnsche Peel (NL) 2020 | Base first | 4.4 ha | 39 ha | 459 ha | 2,452 ha |
| Deurnsche Peel (NL) 2020 | Base 1 Dec | 4.4 ha | 56 ha | 549 ha | 2,973 ha |
| Deurnsche Peel (NL) 2020 | Base now | 3 ha | 41 ha | 94 ha | 156 ha |
| Deurnsche Peel (NL) 2020 | Unfavourable first | 39 ha | 973 ha | 5,079 ha | 8,081 ha |
| Deurnsche Peel (NL) 2020 | Unfavourable 1 Dec | 30 ha | 778 ha | 3,980 ha | 7,539 ha |
| Deurnsche Peel (NL) 2020 | Unfavourable now | 123 ha | 1,239 ha | 4,962 ha | 6,775 ha |
| Meinweg (NL) 2020 | Base first | 7.6 ha | 68 ha | 221 ha | 1,133 ha |
| Meinweg (NL) 2020 | Base 1 Dec | 7.6 ha | 95 ha | 875 ha | 2,685 ha |
| Meinweg (NL) 2020 | Base now | 7.6 ha | 95 ha | 754 ha | 1,763 ha |
| Meinweg (NL) 2020 | Unfavourable first | 85 ha | 1,401 ha | 4,163 ha | 7,440 ha |
| Meinweg (NL) 2020 | Unfavourable 1 Dec | 61 ha | 1,250 ha | 3,898 ha | 7,224 ha |
| Meinweg (NL) 2020 | Unfavourable now | 61 ha | 1,305 ha | 4,222 ha | 7,551 ha |
| Wareham Forest (UK) 2020 | Base first | 1.7 ha | 9.3 ha | 29 ha | 49 ha |
| Wareham Forest (UK) 2020 | Base 1 Dec | 1.7 ha | 11 ha | 40 ha | 66 ha |
| Wareham Forest (UK) 2020 | Base now | 2.1 ha | 11 ha | 34 ha | 45 ha |
| Wareham Forest (UK) 2020 | Unfavourable first | 27 ha | 324 ha | 1,012 ha | 1,263 ha |
| Wareham Forest (UK) 2020 | Unfavourable 1 Dec | 21 ha | 223 ha | 852 ha | 1,097 ha |
| Wareham Forest (UK) 2020 | Unfavourable now | 22 ha | 283 ha | 957 ha | 1,189 ha |
| Hohes Venn (BE) 2026 | Base first | 0.1 ha | 5.8 ha | 31 ha | 112 ha |
| Hohes Venn (BE) 2026 | Base 1 Dec | 1.4 ha | 16 ha | 54 ha | 206 ha |
| Hohes Venn (BE) 2026 | Base now | 1.7 ha | 16 ha | 35 ha | 107 ha |
| Hohes Venn (BE) 2026 | Unfavourable first | 15 ha | 137 ha | 447 ha | 1,071 ha |
| Hohes Venn (BE) 2026 | Unfavourable 1 Dec | 7.7 ha | 85 ha | 279 ha | 788 ha |
| Hohes Venn (BE) 2026 | Unfavourable now | 7.7 ha | 85 ha | 279 ha | 787 ha |
| Bohemian Switzerland (CZ) 2022, first day | Base first | 0.3 ha | 0.9 ha | 3.4 ha | 9.6 ha |
| Bohemian Switzerland (CZ) 2022, first day | Base 1 Dec | 0.3 ha | 1.4 ha | 18 ha | 70 ha |
| Bohemian Switzerland (CZ) 2022, first day | Base now | 0.3 ha | 1.6 ha | 7.2 ha | 13 ha |
| Bohemian Switzerland (CZ) 2022, first day | Unfavourable first | 0.6 ha | 3.3 ha | 17 ha | 65 ha |
| Bohemian Switzerland (CZ) 2022, first day | Unfavourable 1 Dec | 0.1 ha | 4.1 ha | 72 ha | 231 ha |
| Bohemian Switzerland (CZ) 2022, first day | Unfavourable now | 0.1 ha | 4.7 ha | 71 ha | 271 ha |

## Shape and direction against the final scar

At the reference time of each fire (the last timed report). "Scar covered" is the share of the EFFIS scar the model has reached; "inside scar" is the share of the modelled area that lies on the scar; the direction error is the angle between the bearings from the start to the centre of the scar and to the centre of the modelled area. Where the start is inferred from the scar, agreement in direction is partly built in.

| Fire | Reference time | Base 1 Dec: covered / inside / direction | Base now | Unfavourable 1 Dec | Unfavourable now | Base reaches the scar area, 1 Dec → now |
| --- | ---: | --- | --- | --- | --- | --- |
| Treuenbrietzen 2018 | 8 h | 48 % / 53 % / 3° | 30 % / 44 % / 6° | 99 % / 18 % / 0° | 99 % / 16 % / 2° | after 9.3 h → not within 12 h |
| Lübtheen 2019 | 10.27 h | 99 % / 53 % / 2° | 99 % / 53 % / 1° | 99 % / 8 % / 13° | 99 % / 8 % / 13° | after 6.5 h → after 6.5 h |
| Beelitz 2022 | 12 h | 99 % / 25 % / 20° | 41 % / 20 % / 37° | 99 % / 3 % / 16° | 99 % / 2 % / 12° | after 4.0 h → after 6.0 h |
| Lübtheen 2023 | 9 h | 100 % / 25 % / 1° | 100 % / 26 % / 5° | 100 % / 3 % / 6° | 100 % / 3 % / 4° | after 5.2 h → after 5.2 h |
| Falkenberg (Kölsa-Rehfeld) 2022 | 7 h | 34 % / 63 % / 41° | 35 % / 70 % / 35° | 95 % / 23 % / 45° | 95 % / 26 % / 42° | after 9.0 h → after 11.5 h |
| Deurnsche Peel (NL) 2020 | 4.57 h | 19 % / 44 % / 55° | 11 % / 98 % / 44° | 43 % / 13 % / 39° | 45 % / 8 % / 52° | after 6.5 h → not within 12 h |
| Meinweg (NL) 2020 | 4.98 h | 73 % / 23 % / 13° | 72 % / 26 % / 15° | 99 % / 6 % / 16° | 99 % / 5 % / 13° | after 3.7 h → after 3.7 h |
| Wareham Forest (UK) 2020 | 21.67 h | 32 % / 88 % / 14° | 22 % / 93 % / 9° | 100 % / 18 % / 9° | 100 % / 17 % / 8° | not within 22 h → not within 22 h |
| Hohes Venn (BE) 2026 | 26.6 h | 15 % / 47 % / 166° | 6 % / 71 % / 44° | 47 % / 32 % / 82° | 49 % / 32 % / 88° | not within 27 h → not within 27 h |
| Bohemian Switzerland (CZ) 2022, first day | 6.15 h | 1 % / 90 % / 21° | 1 % / 99 % / 35° | 4 % / 74 % / 20° | 4 % / 83 % / 24° | not within 12 h → not within 12 h |

## Timing against dated satellite detections

Each satellite overpass that detected the fire (NASA FIRMS yearly country files: MODIS about 1 km, VIIRS S-NPP 375 m) marks places the fire had reached by then. Only detections on or within 500 m of the EFFIS scar are used. "Reached" is the share of those detections the model has reached, within half a pixel, by the time of the overpass; the lag is the median time by which the model arrives after the overpass (negative: before; "never" when the model does not get there within the run). This tests timing and direction, not area. A detection marks heat somewhere within its pixel, possibly burning-out ground behind the front, and a fire that was fought can be detected where an unsuppressed model would long have passed.

| Fire | Overpass (UTC) | Sensor | Hours after start | Detections | Reached by base, 1 Dec → now | Reached by unfavourable, 1 Dec → now | Median lag of base now (h) |
| --- | --- | --- | ---: | ---: | --- | --- | ---: |
| Treuenbrietzen 2018 | 2018-08-23 12:09 | VIIRS | 1.7 | 3 | 67 % → 67 % | 67 % → 67 % | -0.8 |
| Treuenbrietzen 2018 | 2018-08-23 12:13 | MODIS | 1.7 | 1 | 0 % → 0 % | 0 % → 0 % | 2.4 |
| Lübtheen 2019 | 2019-06-30 12:19 | MODIS | 1.6 | 2 | 50 % → 50 % | 100 % → 100 % | -1.6 |
| Lübtheen 2019 | 2019-06-30 13:19 | VIIRS | 2.6 | 3 | 67 % → 67 % | 100 % → 100 % | -1.1 |
| Lübtheen 2019 | 2019-06-30 20:06 | MODIS | 9.4 | 5 | 100 % → 100 % | 100 % → 100 % | -4.5 |
| Lübtheen 2019 | 2019-06-30 21:44 | MODIS | 11 | 3 | 100 % → 100 % | 100 % → 100 % | -7.2 |
| Beelitz 2022 | 2022-06-19 11:35 | MODIS | 1.3 | 1 | 100 % → 100 % | 100 % → 100 % | -1.3 |
| Beelitz 2022 | 2022-06-19 21:01 | MODIS | 10.8 | 4 | 100 % → 50 % | 100 % → 100 % | -9.7 |
| Lübtheen 2023 | 2023-06-12 12:23 | VIIRS | 0.4 | 2 | 0 % → 0 % | 0 % → 0 % | 0.7 |
| Lübtheen 2023 | 2023-06-12 12:59 | MODIS | 1 | 1 | 100 % → 100 % | 100 % → 100 % | -1 |
| Lübtheen 2023 | 2023-06-12 20:56 | MODIS | 8.9 | 2 | 100 % → 100 % | 100 % → 100 % | -6.6 |
| Falkenberg (Kölsa-Rehfeld) 2022 | 2022-07-25 12:41 | MODIS | 1.2 | 3 | 0 % → 0 % | 67 % → 67 % | 0.9 |
| Falkenberg (Kölsa-Rehfeld) 2022 | 2022-07-25 13:00 | VIIRS | 1.5 | 5 | 0 % → 0 % | 0 % → 0 % | never |
| Falkenberg (Kölsa-Rehfeld) 2022 | 2022-07-25 20:35 | MODIS | 9.1 | 3 | 100 % → 100 % | 100 % → 100 % | -7 |
| Deurnsche Peel (NL) 2020 | 2020-04-20 11:06 | VIIRS | 0.5 | 5 | 0 % → 0 % | 20 % → 20 % | 2.4 |
| Deurnsche Peel (NL) 2020 | 2020-04-20 12:25 | MODIS | 1.8 | 3 | 67 % → 67 % | 100 % → 100 % | -1.4 |
| Deurnsche Peel (NL) 2020 | 2020-04-20 12:46 | VIIRS | 2.2 | 7 | 29 % → 29 % | 100 % → 100 % | 0.4 |
| Meinweg (NL) 2020 | 2020-04-20 12:25 | MODIS | 1.4 | 2 | 50 % → 50 % | 100 % → 100 % | -1.4 |
| Meinweg (NL) 2020 | 2020-04-20 12:46 | VIIRS | 1.8 | 2 | 50 % → 50 % | 100 % → 100 % | -0.9 |
| Meinweg (NL) 2020 | 2020-04-20 21:50 | MODIS | 10.8 | 3 | 100 % → 100 % | 100 % → 100 % | -7.1 |
| Wareham Forest (UK) 2020 | 2020-05-18 12:21 | VIIRS | 1 | 3 | 67 % → 67 % | 67 % → 67 % | -0.4 |
| Wareham Forest (UK) 2020 | 2020-05-18 12:49 | MODIS | 1.5 | 1 | 100 % → 100 % | 100 % → 100 % | -1.5 |
| Wareham Forest (UK) 2020 | 2020-05-18 14:02 | VIIRS | 2.7 | 10 | 30 % → 30 % | 100 % → 100 % | 2.5 |
| Wareham Forest (UK) 2020 | 2020-05-19 02:15 | VIIRS | 14.9 | 2 | 50 % → 50 % | 100 % → 100 % | -8 |
| Bohemian Switzerland (CZ) 2022, first day | 2022-07-24 10:20 | MODIS | 5 | 1 | 0 % → 0 % | 0 % → 0 % | never |
| Bohemian Switzerland (CZ) 2022, first day | 2022-07-24 11:38 | VIIRS | 6.3 | 2 | 0 % → 0 % | 50 % → 50 % | never |
| Bohemian Switzerland (CZ) 2022, first day | 2022-07-24 11:58 | MODIS | 6.6 | 2 | 0 % → 0 % | 50 % → 100 % | never |

Detections on the scar before the stated outbreak time: Treuenbrietzen 2018 (2018-08-23 10:27 UTC MODIS, 1) · Lübtheen 2019 (2019-06-30 10:32 UTC MODIS, 4) · Deurnsche Peel (NL) 2020 (2020-04-20 10:39 UTC MODIS, 2) · Bohemian Switzerland (CZ) 2022, first day (2022-07-24 00:09 UTC VIIRS, 2; 2022-07-24 01:50 UTC VIIRS, 1). They point to an earlier fire on the same ground or to a wrong start time.

## Sensitivity: station wind instead of reanalysis

Wind speed, direction and gusts from a nearby DWD station (hourly means of 10-minute values, the highest gust of the hour) replace the reanalysis; temperature and humidity stay. Definitions as shipped now. Not part of the error table above.

| Fire | Station | Time after start | Reported | Base, reanalysis → station | Unfavourable, reanalysis → station |
| --- | --- | ---: | ---: | --- | --- |
| Falkenberg (Kölsa-Rehfeld) 2022 | Doberlug-Kirchhain (DWD 01001), 27 km east | 7 h | 850 ha | 200 → 282 ha (×0.33) | 1,450 → 2,705 ha (×3.18) |

Inputs: weather from the Open-Meteo historical archive (reanalysis, hourly); elevation from Terrain Tiles; land cover from the OpenFreeMap tile set `planet/20261122_124456_pt`, which is the map of today and not of the fire year; scars from EFFIS. Runs that reach the edge of the 20 km model area are cut off there: Lübtheen 2019 (unfavourable first), Lübtheen 2019 (unfavourable 1 Dec), Lübtheen 2019 (unfavourable now), Beelitz 2022 (unfavourable first), Beelitz 2022 (unfavourable 1 Dec), Beelitz 2022 (unfavourable now), Deurnsche Peel (NL) 2020 (unfavourable first), Deurnsche Peel (NL) 2020 (unfavourable 1 Dec), Deurnsche Peel (NL) 2020 (unfavourable now), Meinweg (NL) 2020 (unfavourable first), Meinweg (NL) 2020 (unfavourable 1 Dec), Meinweg (NL) 2020 (unfavourable now).

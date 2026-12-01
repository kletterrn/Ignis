# Hindcast results

Generated 2026-12-01 by `node validation/hindcast/run.cjs`; do not edit by hand. Method, sources and limits are in [README.md](README.md), the discussion in [VALIDATION.md](../../VALIDATION.md).

Every figure compares the **unsuppressed** model with a fire that was fought, at least in part. "Before" is the scenario definition first published with the spread model (commit 2de19a1); "after" is the definition now shipped. The three *tuning* fires were used to choose the new definition, the two *test* fires were run only afterwards.

## Fires

| Fire | Set | Start (UTC) | Start location | EFFIS scar | Official area | Weather over the run (reanalysis) |
| --- | --- | --- | --- | ---: | ---: | --- |
| Treuenbrietzen 2018 | tuning | 2018-08-23 10:30 | inferred: upwind end of the scar (52.03511, 12.91031) | 251 ha | 334 ha | wind 10.6 km/h, gusts 27.2 km/h, 29.1 °C, 36.9 % |
| Lübtheen 2019 | tuning | 2019-06-30 10:44 | inferred: upwind end of the scar (53.26924, 11.12434) | 715 ha | 950 ha | wind 16.1 km/h, gusts 35.7 km/h, 23.8 °C, 57 % |
| Beelitz 2022 | tuning | 2022-06-19 10:15 | inferred: upwind end of the scar (52.27229, 12.94624) | 220 ha | 233 ha | wind 19.2 km/h, gusts 42.8 km/h, 26.2 °C, 48.8 % |
| Lübtheen 2023 | test | 2023-06-12 12:00 | inferred: upwind end of the scar (53.27092, 11.13594) | 103 ha | 100 ha | wind 13.2 km/h, gusts 30 km/h, 22.1 °C, 33.8 % |
| Falkenberg (Kölsa-Rehfeld) 2022 | test | 2022-07-25 11:28 | inferred: upwind end of the scar (51.54659, 13.19167) | 405 ha | 822 ha | wind 14.1 km/h, gusts 29.5 km/h, 30.7 °C, 36.3 % |

## Modelled area at the times for which an area was reported

Model area in hectares, and in brackets the factor between model and report. A factor below 1 means the model burned less than was reported.

| Fire | Set | Time after start | Reported | Base before | Base after | Unfavourable before | Unfavourable after |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Treuenbrietzen 2018 | tuning | 8 h | 334 ha | 9.1 (×0.03) | 223 (×0.67) | 2,299 (×6.88) | 1,415 (×4.24) |
| Lübtheen 2019 | tuning | 3 h | 35 ha | 3.4 (×0.1) | 98 (×2.79) | 665 (×19) | 656 (×19) |
| Lübtheen 2019 | tuning | 4.27 h | 180 ha | 7 (×0.04) | 271 (×1.51) | 1,564 (×8.69) | 1,575 (×8.75) |
| Lübtheen 2019 | tuning | 19 h | 430 ha | 47 (×0.11) | 1,458 (×3.39) | 10,213 (×24) | 9,750 (×23) |
| Beelitz 2022 | tuning | 5 h | 180 ha | 26 (×0.14) | 303 (×1.68) | 3,623 (×20) | 2,264 (×13) |
| Beelitz 2022 | tuning | 12 h | 233 ha | 103 (×0.44) | 862 (×3.7) | 9,315 (×40) | 8,430 (×36) |
| Lübtheen 2023 | test | 9 h | 100 ha | 10 (×0.1) | 413 (×4.13) | 5,233 (×52) | 3,180 (×32) |
| Falkenberg (Kölsa-Rehfeld) 2022 | test | 7 h | 850 ha | 7.6 (×0.01) | 215 (×0.25) | 2,495 (×2.93) | 1,664 (×1.96) |

What was reported, and by whom:

- Treuenbrietzen 2018, 8 h: official greatest extent, assumed reached by the evening; see spreadBasis.
- Lübtheen 2019, 3 h: about 35 ha less than three hours after the call.
- Lübtheen 2019, 4.27 h: about 180 ha at 17:00 local.
- Lübtheen 2019, 19 h: more than 430 ha overnight; clock time approximate (taken as 07:45 local on 1 July).
- Beelitz 2022, 5 h: about 180 ha in five hours.
- Beelitz 2022, 12 h: official final area, spread stopped during the night.
- Lübtheen 2023, 9 h: about 100 ha late in the evening.
- Falkenberg (Kölsa-Rehfeld) 2022, 7 h: 850 ha after the blow-up (Saxon commission report); includes open land that EFFIS does not map.

## Error of the modelled area

Mean absolute logarithmic error over the timed reports, every fire weighted equally; the "typical factor" is its exponential (2 means: off by a factor of two, in either direction). The bias factor is above 1 when the model burns more than was reported.

| Scenario | Fires | Reports | Typical factor before | Typical factor after | Bias factor before | Bias factor after | Reports within a factor of 3, before → after |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Base | tuning | 6 | 12.52 | 2.08 | 0.08 | 1.59 | 1 → 4 of 6 |
| Base | test | 2 | 32.95 | 4.04 | 0.03 | 1.02 | 0 → 0 of 2 |
| Unfavourable | tuning | 6 | 14.55 | 11.19 | 14.55 | 11.19 | 0 → 0 of 6 |
| Unfavourable | test | 2 | 12.39 | 7.89 | 12.39 | 7.89 | 1 → 1 of 2 |

## Area by model hour

| Fire | Scenario | 1 h | 3 h | 6 h | 12 h |
| --- | --- | ---: | ---: | ---: | ---: |
| Treuenbrietzen 2018 | Base before | 0.6 ha | 1.9 ha | 6.5 ha | 15 ha |
| Treuenbrietzen 2018 | Base after | 4.1 ha | 33 ha | 151 ha | 320 ha |
| Treuenbrietzen 2018 | Unfavourable before | 38 ha | 309 ha | 1,618 ha | 2,998 ha |
| Treuenbrietzen 2018 | Unfavourable after | 31 ha | 206 ha | 1,014 ha | 2,041 ha |
| Lübtheen 2019 | Base before | 0.9 ha | 3.4 ha | 13 ha | 34 ha |
| Lübtheen 2019 | Base after | 9.9 ha | 98 ha | 643 ha | 1,442 ha |
| Lübtheen 2019 | Unfavourable before | 50 ha | 665 ha | 3,386 ha | 9,580 ha |
| Lübtheen 2019 | Unfavourable after | 53 ha | 656 ha | 3,414 ha | 9,317 ha |
| Beelitz 2022 | Base before | 0.9 ha | 5.7 ha | 38 ha | 103 ha |
| Beelitz 2022 | Base after | 7.5 ha | 129 ha | 391 ha | 862 ha |
| Beelitz 2022 | Unfavourable before | 61 ha | 734 ha | 5,216 ha | 9,315 ha |
| Beelitz 2022 | Unfavourable after | 55 ha | 754 ha | 3,250 ha | 8,430 ha |
| Lübtheen 2023 | Base before | 0.6 ha | 1.3 ha | 4.6 ha | 18 ha |
| Lübtheen 2023 | Base after | 4.2 ha | 38 ha | 138 ha | 686 ha |
| Lübtheen 2023 | Unfavourable before | 35 ha | 328 ha | 1,633 ha | 6,487 ha |
| Lübtheen 2023 | Unfavourable after | 31 ha | 275 ha | 930 ha | 4,620 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Base before | 0.6 ha | 2.5 ha | 6.3 ha | 22 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Base after | 6.1 ha | 45 ha | 164 ha | 810 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Unfavourable before | 31 ha | 353 ha | 2,132 ha | 7,210 ha |
| Falkenberg (Kölsa-Rehfeld) 2022 | Unfavourable after | 29 ha | 263 ha | 1,312 ha | 4,541 ha |

## Shape and direction against the final scar

At the reference time of each fire (the last timed report). "Scar covered" is the share of the EFFIS scar the model has reached; "inside scar" is the share of the modelled area that lies on the scar; the direction error is the angle between the bearings from the start to the centre of the scar and to the centre of the modelled area. Where the start is inferred from the scar, agreement in direction is partly built in.

| Fire | Reference time | Base before: covered / inside / direction | Base after | Unfavourable before | Unfavourable after | Base reaches the scar area, before → after |
| --- | ---: | --- | --- | --- | --- | --- |
| Treuenbrietzen 2018 | 8 h | 4 % / 98 % / 6° | 48 % / 53 % / 3° | 99 % / 11 % / 2° | 99 % / 18 % / 0° | not within 12 h → after 9.3 h |
| Lübtheen 2019 | 19 h | 7 % / 100 % / 4° | 99 % / 48 % / 3° | 99 % / 7 % / 11° | 99 % / 7 % / 13° | not within 19 h → after 6.5 h |
| Beelitz 2022 | 12 h | 28 % / 60 % / 19° | 99 % / 25 % / 20° | 99 % / 2 % / 15° | 99 % / 3 % / 16° | not within 12 h → after 4.0 h |
| Lübtheen 2023 | 9 h | 9 % / 95 % / 9° | 100 % / 25 % / 1° | 100 % / 2 % / 3° | 100 % / 3 % / 6° | not within 12 h → after 5.2 h |
| Falkenberg (Kölsa-Rehfeld) 2022 | 7 h | 2 % / 98 % / 35° | 34 % / 63 % / 41° | 98 % / 16 % / 40° | 95 % / 23 % / 45° | not within 12 h → after 9.0 h |

Inputs: weather from the Open-Meteo historical archive (reanalysis, hourly); elevation from Terrain Tiles; land cover from the OpenFreeMap tile set `planet/20261122_124456_pt`, which is the map of today and not of the fire year; scars from EFFIS. Runs that reach the edge of the 20 km model area are cut off there: Lübtheen 2019 (unfavourable before), Lübtheen 2019 (unfavourable after), Beelitz 2022 (unfavourable before), Beelitz 2022 (unfavourable after).

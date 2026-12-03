# Hindcast: the spread model against past fires

This folder reruns past German forest fires with the code the dashboard ships
(`static/firemodel.js`, `static/spread.js`, `static/landcover.js`,
`static/scenarios.js`) and compares the outcome with what was reported and
mapped. Results: [RESULTS.md](RESULTS.md) (generated), `results.json` (the same
as data), [STEPS.md](STEPS.md) (each change of 3 December 2026 on its own, on
the tuning fires), `SWEEP.txt` (the candidate definitions compared on
1 December). The rules of the comparison, the tuning/control split and the
measures are fixed in [PROTOCOL.md](PROTOCOL.md), committed before any
definition was changed in that round.

It is **not a validation** of the model, and the section "What this cannot
show" says why; SPREAD_MODEL.md lists what a validation would need and
RESULTS.md evaluates those criteria.

## Run it

Node 22 or newer, no packages to install.

```
node validation/hindcast/run.cjs                # all fires; writes results.json and RESULTS.md
node validation/hindcast/run.cjs --fire beelitz-2022
node validation/hindcast/run.cjs --steps        # each change of 3 Dec on its own, tuning fires; writes STEPS.md
node validation/hindcast/run.cjs --sweep        # candidate definitions of 1 Dec on the tuning fires; writes SWEEP.txt
node --test tests/*.test.cjs                    # includes tests/hindcast.test.cjs, no network needed
```

The first run downloads elevation and land-cover tiles into
`data/hindcast-cache/` (ignored by git; set `IGNIS_HINDCAST_CACHE` to move it).
Weather, scar outlines, dated satellite detections, vegetation greenness and
station wind of the fire set are kept in `inputs/` so a rerun does not depend
on the providers (`IGNIS_HINDCAST_OFFLINE=1` refuses any download). Land cover is the one input that moves: the
cache remembers which OpenFreeMap tile set it first used
(`data/hindcast-cache/openfreemap/template.txt`); delete that file to take the
current map, and expect slightly different figures.

After changing a scenario in `static/scenarios.js`, rerun
`node validation/hindcast/run.cjs`. A test fails while `results.json` belongs
to other definitions.

## Inputs

| Input | Source | Note |
| --- | --- | --- |
| Weather | Open-Meteo historical weather API (reanalysis), hourly, from four days before the outbreak | The dashboard uses the DWD ICON forecast instead. Reanalysis wind is an hourly mean over a model cell of several kilometres; it does not contain thunderstorm outflows |
| Elevation | Terrain Tiles (Terrarium PNG), decoded by a small reader in `lib.cjs` | Same tiles and sampling as the dashboard |
| Land cover | OpenFreeMap vector tiles, read by `static/landcover.js` | Today's map, not the map of the fire year; forest counts as conifer / mixed, the dashboard default |
| Scar | EFFIS burnt areas, yearly layers `modis.ba.poly.<year>` (2026: the layer without year) | Satellite mapping; usually smaller than the official area, because open land and lightly burned stands are missed |
| Forest type | CORINE Land Cover 5 ha (2018), WMS of the BKG, read back from the legend colours | As in the dashboard; Germany only, so the fires abroad use the conifer default. For fires from 2018 on, CORINE also restores forest where today's map shows the scar as heath, scrub or grass (PROTOCOL.md rule 3) |
| Vegetation greenness | NASA GIBS, MODIS Terra NDVI: the 16-day composite that ended before the fire day against the monthly composites of the two years before, 3 km around the start | As in the dashboard (`static/vegetation.js`). Kept in `inputs/vegetation-<id>.json` |
| Start time | The earlier of the documented outbreak and the first FIRMS detection on the scar in the 24 hours before it (PROTOCOL.md rule 1) | Report times keep their clock time; RESULTS.md lists both start times |
| Dated detections | NASA FIRMS yearly country files (MODIS, VIIRS S-NPP; https://firms.modaps.eosdis.nasa.gov/country/), no key | NOAA-20 is not in these files; 2026 files are not yet published. Kept in `inputs/detections-<id>.json` |
| Station wind (sensitivity) | DWD Climate Data Center, 10-minute wind and extreme wind, made hourly by `station_wind.py` | Only Falkenberg 2022 (Doberlug-Kirchhain, 27 km east); not used in the main comparison |
| Reported areas and times | State parliament papers, ministry reports, district presentations, press chronicles (see below) | Rounded figures from an incident, not measurements |

## Fire-fighting reading: the fixed standard response

The third reading (base scenario with fire-fighting, `scenarios.FORCES`) runs
for every fire with one response, written down before any control fire was
run: two engines 15 minutes after the model start, six more after 60 minutes,
no hand crews. It is not the documented response of any fire; it shows how the
reading behaves against fires that were fought. It is not part of any
criterion.

## The fires

A fire is used only if sources give the day **and clock time** of the outbreak
and EFFIS holds an outline of the same event. Since PROTOCOL.md (3 December
2026) there are two roles: ten *tuning* fires, which may be looked at fire by
fire (the three of 1 December and the seven that were "test" fires until
3 December), and twelve *control* fires, admitted after the definitions were
frozen and run once.

| Fire | Set | Outbreak (local time) | Reported areas used | Fire-fighting |
| --- | --- | --- | --- | --- |
| Treuenbrietzen, 23 Aug 2018 | tuning | "am Mittag"; police on scene from 14:00. Taken as 12:30, which is an assumption | 334 ha greatest extent (Landtag Brandenburg Drs. 6/9672, preliminary), taken as reached after 8 h because the fire grew to "over 300 ha within a few hours" and the evacuations were complete about 19:00. No hourly record exists | restricted by wartime ammunition; stated as full fire |
| Lübtheen, 30 June 2019 | tuning | call 12:44, alarm 12:47 (Nordkurier chronicle, read in full on 3 December 2026); MODIS saw the fire at 12:32 | 35 ha at 15:00 and 432 ha at 23:00 (Landrat Sternberg, FNR Waldbrandtagung 2023; the chronicle gives the same figures without times). The earlier "180 ha at 17:00" is dropped: in the chronicle 17:00 belongs to the number of responders. Final 950 ha (Landtag MV Drs. 7/4140) | no direct attack at first: entry ban because of ammunition |
| Beelitz, 19 June 2022 | tuning | 12:15 | about 180 ha in 5 h (Landkreis Potsdam-Mittelmark); final 233 ha (MIK Brandenburg) after a burn-out and rain in the night | delayed and partial |
| Lübtheen, 12 June 2023 | test | shortly after 14:00 | about 100 ha late in the evening (BImA: about 100 ha within 24 h) | perimeter wetted; firebreaks and wells built after 2019 |
| Falkenberg/Elster (Kölsa-Rehfeld), 25 July 2022 | test | 13:28 | 850 ha after a blow-up under a storm line (Saxon expert commission); the two state reports disagree on the hour and on the total (822 ha or 1,100 ha) | partly fought; three wind shifts in four hours, gusts about 80 km/h |
| Deurnsche Peel (NL), 20 April 2020 | test, added 3 Dec 2026 | first 112 call 12:37 (investigation report NBO 2-2020), which also gives the **ignition point** | about 100 ha in a report published 17:11 (Omroep Brabant) | fought from the start; bog with purple moor grass, bracken, birch |
| Meinweg (NL), 20 April 2020 | test, added 3 Dec 2026 | first report 13:01 (NIPV factsheet) | more than 30 ha around 18:00 (nieuws.nl); the flare-up of the next day is not modelled | fought; heath, pine, birch |
| Wareham Forest (UK), 18 May 2020 | test, added 3 Dec 2026 | crew sent 12:20 BST to investigate smoke (swanage.news) | 183 ha in the update of 10:00 on 19 May | fought, major incident; lowland heath, conifers |
| Hohes Venn / Hautes Fagnes (BE), 14 August 2026 | test, added 3 Dec 2026 | "vers 13h06" (Governor of the Province of Liège) | about 1 ha at 14:30 and 60 ha at 16:30 (VRT); about 1,600 ha in a report published 15:44 on 15 August | fought with aircraft; bog with moor grass, partly peat |
| Bohemian Switzerland (CZ), 24 July 2022, first day only | test, added 3 Dec 2026 | first report 07:21 (Czech fire service analysis) | about 2 ha at 10:06 and 3 ha at 13:30 | fought from the first hours; spruce and pine with heavy deadwood |

### Control fires (added 3 December 2026, run once with the definitions of commit bd4c24f)

Researched in the notes of 3 December 2026 (sources with quotes per figure; the
UK and the NL/BE/PL entries were read by research agents, two of them
re-checked). Times local.

| Fire | Outbreak | Reported areas used | Fuel | Fire-fighting |
| --- | --- | --- | --- | --- |
| Dunwich Heath (UK), 29 Jul 2026 | first call 16:49 BST (Suffolk County Council) | 100 ha at 13:00 and 150 ha at 17:30 on 30 Jul (incident page) | heath, peat | up to 20 pumps, helicopter |
| Mariapeel (NL), 31 Aug 2022 | discovered about 06:30 (NOS) | 20 ha at 11:30, 34 ha at 14:00 (NOS) | raised bog | four platoons, helicopter |
| Weerter- en Budelerbergen (NL), 30 Apr 2026 | about 13:20 (NOS liveblog) | 50 ha at 15:51, 70 ha at 20:33 | heath, pine (crown fire) | about 100 firefighters, Chinooks |
| 't Harde (NL), 29 Apr 2026 | about 11:30 (NOS liveblog) | 500 ha at 19:57 (perhaps the range size; final 427 ha) | heath | restricted by ordnance |
| Międzyleś (PL), 28 May 2026 | 13:37 (Interia) | more than 10 ha at 20:00 | pine | brigades, aircraft |
| Thursley Common (UK), 30 May 2020 | about 16:30 BST (Alton Herald) | 20 ha at 18:30 | heath | 25 units |
| Chobham Common (UK), 7 Aug 2020 | 12:25 BST (Surrey FRS via PA) | 41 ha in a report of 22:19; 57 ha at 18:00 on 8 Aug | heath | major incident |
| Marsden Moor (UK), 21 Apr 2019 | 18:23 BST (West Yorkshire FRS report) | over 280 ha in a report stamped 15:11 on 22 Apr | moor | 15 appliances, helicopters |
| New Forest A31 (UK), 9 Aug 2026 | vehicle fire about 17:24 BST (PA) | 100 ha in a report of 14:28 on 10 Aug | heath | 26 engines |
| Biebrza, Polkowo (PL), 20 Apr 2025 | about 14:31 (State Fire Service) | over 400 ha at 09:00 and 450 ha at 20:00 on 21 Apr (EFFIS maps 186 ha) | grass, reed | helicopters, aircraft |
| Hohes Venn near Eupen (BE), 29 May 2023 | about 17:30 (VRT) | 180 ha in a report published 06:12 on 30 May | moor grass | crews from BE and DE |
| Babben-Birkwalde (DE), 1 Jul 2025 | alarm 12:28 (Waldbrandbericht Brandenburg 2025) | 13 ha, "unchanged", report updated 22:41 | pine | about 300 firefighters |

Not admitted, among the strongest leads: Biebrza 2020 and Kozaki 2026 (areas
only "in the morning" / "by night"), Langdale 2025 (smouldering since June),
Saddleworth 2018 (re-ignition without a time), Müritz 2026, Hürtgenwald 2026,
Hirzweiler 2026 (the only broadleaf candidate) and Boschhuizerbergen 2026 (no
clock time of the outbreak), Meppen 2018 (two seats, peat, no area within 36 h).
The 2026 fires have no FIRMS country files yet, so no satellite timing.

A start location is published for one fire (Deurnsche Peel). For the others the
start is **inferred**: the upwind end of the burnable part of the EFFIS scar for the
mean wind of the first six hours (`upwindEnd` in `lib.cjs`). Three of the
fires had several seats of fire; the model starts one.

Sources: Landtag Brandenburg Drs. 6/9672 and MIK Brandenburg "Waldbrände 2018";
MIK Brandenburg "Bericht zur Waldbrandsaison 2022"; Landkreis
Potsdam-Mittelmark, presentation at the LSTE Brandenburg ("Regionale
Großlagen"); Landtag Mecklenburg-Vorpommern Drs. 7/4140; Nordkurier,
"Ein Blick zurück: So war der Waldbrand bei Lübtheen 2019" and reports of
12 June 2023; BImA release of 19 June 2023; Saxon "Expertenkommission
Waldbrände Sommer 2022". Each entry in `fires.json` names its basis.

### Fires left out, and why

| Fire | Reason |
| --- | --- |
| Jüterbog, July 2018 and June 2019; Lieberoser Heide, July 2018 and June 2019; Gohrischheide, July 2025 | no clock time of the outbreak found in an accessible source |
| Jüterbog, 31 May 2023 | outbreak known (about 19:00) but no start location, and a fire that grew in bursts over ten days; a single run from one point cannot stand for it |
| Treuenbrietzen, 17 June 2022 | burned on the 2018 scar and escaped twice on later days after wind shifts; three phases, start points of the escapes unknown |
| Gohrischheide, 23 June 2022 | at least four seats of arson; 32 ha on the first day, main run the next day from an unknown line |
| Lieberoser Heide, 4 July 2022 | slow fire in a bog over six days; ground and peat fire is outside the model |
| Gösselsdorf (Saalfelder Höhe), 2 July 2025 | reported 250 to 270 ha against 71 ha in EFFIS; the outline cannot be trusted as the same extent |

Leaving fires out is a selection. Nine of these ten burned for several days
or from several seats on ammunition-contaminated land, exactly the cases a
single run from one point describes worst.

## What is compared

- **Area at the times for which an area was reported** (model divided by
  report). This is the main measure and the one the definitions were chosen
  on: the mean absolute logarithmic error, every fire weighted equally.
- **Shape against the final scar** at the last timed report: share of the scar
  the model reached, share of the model that lies on the scar, and the angle
  between the two centres as seen from the start.
- Area after 1, 3, 6 and 12 model hours, and the time at which the model
  reaches the scar area.
- **Timing against dated satellite detections.** Every MODIS or VIIRS
  detection on or within 500 m of the scar marks a place the fire had reached
  by its overpass. The report gives, per overpass, the share of those places
  the model has reached by then (within half a pixel) and the median lag.
  Detections on the scar before the stated outbreak point to a wrong start
  time or an earlier fire.
- **Sensitivity to station wind** for fires with a nearby DWD station
  (`stationWind` in `fires.json`), outside the error table.

## How the scenario definitions were chosen

`SWEEP.txt` lists 40 candidate definitions of the base scenario on the three
tuning fires: conifer forest as needle litter (fuel model 9), as litter with
understory (10) or as timber with grass and understory (2); wind under the
canopy at 0.2 or 0.3 of the open wind; mean wind or a quarter of the way to
the gusts; no crown fire or a canopy base at 1.5, 2 or 3 m.

- The first published definition (model 9, canopy factor 0.2, mean wind) was
  the worst of the 40: typically a factor of 12.5 off, burning 8 % of the
  reported area.
- The four candidates with fuel model 2 at mean wind scored best (factor
  2.1) and differ by less than the rounding. The simplest of them, without a
  crown-fire assumption, is now the base scenario.
- One candidate with model 10 and a canopy base at 1.5 m scored the same on
  these three fires, but candidates that rely on the crown-fire threshold are
  unstable: with the canopy factor at 0.2 instead of 0.3 the same definition
  is 20 times too small at Treuenbrietzen and 3 times too large at Lübtheen,
  because a small change in wind decides whether the threshold is crossed.
- The unfavourable scenario now uses the same fuels with harsher weather, so
  it can no longer fall behind the base scenario on days without crown fire.
  Its wind moves a quarter of the way to the gusts instead of half: the
  smallest of 0.25 / 0.35 / 0.5 with which it still covered at least 95 % of
  every tuning scar at the reference time.

**3 December 2026.** After PROTOCOL.md, five physically motivated changes were
measured one by one on the ten tuning fires ([STEPS.md](STEPS.md)): start at
the first satellite detection, forest of the fire year, ditches no longer
barriers, wetland as tall grass, live fuel and curing from satellite greenness,
spotting from torching trees. Together they moved the base scenario from
typically 3.0 to 2.94 times off (6 → 7 of 15 within a factor of two, bias 1.10
→ 1.55) and the unfavourable scenario's reach of detections from 78 % to 82 %.
A first version of the greenness rule that could make fuel moister, and crown
spotting into continuous fuel, were dropped on physical grounds before the
freeze (SPREAD_MODEL.md gives the reasons and what they did).

Fuel model 2 is a standard model, described by Anderson (1982) for open pine
stands with grass and understory. It was chosen here because it fits three
fires, not because fuel loads were measured in Brandenburg pine stands.

## What this cannot show

- **22 fires.** Twelve control fires with 17 timed reports allow no statement
  of a hit rate. On them the base scenario is typically off by a factor of
  4.9; 4 of 17 reports lie within a factor of two; the changes of 3 December
  did not improve that (RESULTS.md, SPREAD_MODEL.md).
- **The fires were fought.** The model has no fire-fighting. A model area
  above the reported area is expected and cannot be told apart from a model
  that is simply too fast.
- **Start points are inferred from the scar** and the wind for 21 of 22 fires.
  This builds agreement in direction into the comparison, and it places one
  start where some fires had three or four. Satellites saw three fires before
  the outbreak time used, so some runs start late.
- **Reported areas are estimates** made during an incident, some taken from
  the publication time of a news report (Deurnsche Peel, Hohes Venn) rather
  than the time the area was measured.
- **Land cover is today's.** Scars from 2018 and 2019 have since been cleared,
  replanted or mapped differently.
- **Weather is hourly reanalysis.** At Falkenberg a storm line with gusts of
  about 80 km/h drove the fire; the archive has 30 km/h gusts for that
  afternoon, and the model stays four times too small.
- **Barriers and spotting are simple.** Barrier widths are assumed. The base
  scenario has no spotting: at Beelitz it now stops at the railways the real
  fire crossed by spotting, and at Hohes Venn at drainage ditches that were
  probably dry.
- **The unfavourable scenario** was above all 32 reported areas, typically by
  a factor of 17 (tuning) and 30 (control), but it had reached only 85 % of
  the places satellites saw burning on the control fires and 75 % on the
  tuning fires in the first three hours. It is not a safe outer bound early in
  a fire.
- **The fire-fighting reading** uses one standard response for every fire and
  was far too optimistic: the fires in the set escaped the first attack.
- **No mapped progression** exists for any of the fires. Satellite detections
  give a few dated points per fire, at the times of the overpasses, with
  pixels of 375 m to 1 km; rates of spread, flame lengths and arrival times at
  places are tested only that coarsely.

# Hindcast: the spread model against past fires

This folder reruns past German forest fires with the code the dashboard ships
(`static/firemodel.js`, `static/spread.js`, `static/landcover.js`,
`static/scenarios.js`) and compares the outcome with what was reported and
mapped. Results: [RESULTS.md](RESULTS.md) (generated), `results.json` (the same
as data), `SWEEP.txt` (the candidate definitions that were compared).

It is a plausibility check on five fires. It is **not a validation** of the
model, and the section "What this cannot show" says why.

## Run it

Node 22 or newer, no packages to install.

```
node validation/hindcast/run.cjs                # all fires; writes results.json and RESULTS.md
node validation/hindcast/run.cjs --fire beelitz-2022
node validation/hindcast/run.cjs --sweep        # candidate definitions on the tuning fires; writes SWEEP.txt
node --test tests/*.test.cjs                    # includes tests/hindcast.test.cjs, no network needed
```

The first run downloads elevation and land-cover tiles into
`data/hindcast-cache/` (ignored by git; set `IGNIS_HINDCAST_CACHE` to move it).
Weather and scar outlines of the fire set are kept in `inputs/` so a rerun
does not depend on the providers. Land cover is the one input that moves: the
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
| Scar | EFFIS burnt areas, yearly layers `modis.ba.poly.<year>` | Satellite mapping; smaller than the official area in four of five fires, because open land and lightly burned stands are missed |
| Reported areas and times | State parliament papers, ministry reports, district presentations, press chronicles (see below) | Rounded figures from an incident, not measurements |

## The fires

A fire is used only if sources give the day **and clock time** of the outbreak
and EFFIS holds an outline of the same event. Three fires were used to choose
the scenario definitions (*tuning*), two were run only afterwards (*test*).

| Fire | Set | Outbreak (local time) | Reported areas used | Fire-fighting |
| --- | --- | --- | --- | --- |
| Treuenbrietzen, 23 Aug 2018 | tuning | "am Mittag"; police on scene from 14:00. Taken as 12:30, which is an assumption | 334 ha greatest extent (Landtag Brandenburg Drs. 6/9672, preliminary), taken as reached after 8 h because the fire grew to "over 300 ha within a few hours" and the evacuations were complete about 19:00. No hourly record exists | restricted by wartime ammunition; stated as full fire |
| Lübtheen, 30 June 2019 | tuning | call 12:44, alarm 12:47 | about 35 ha in under 3 h, about 180 ha at 17:00, more than 430 ha overnight (Nordkurier chronicle, read through a page summariser and not checked against the article text); final 950 ha (Landtag MV Drs. 7/4140) | no direct attack at first: entry ban because of ammunition |
| Beelitz, 19 June 2022 | tuning | 12:15 | about 180 ha in 5 h (Landkreis Potsdam-Mittelmark); final 233 ha (MIK Brandenburg) after a burn-out and rain in the night | delayed and partial |
| Lübtheen, 12 June 2023 | test | shortly after 14:00 | about 100 ha late in the evening (BImA: about 100 ha within 24 h) | perimeter wetted; firebreaks and wells built after 2019 |
| Falkenberg/Elster (Kölsa-Rehfeld), 25 July 2022 | test | 13:28 | 850 ha after a blow-up under a storm line (Saxon expert commission); the two state reports disagree on the hour and on the total (822 ha or 1,100 ha) | partly fought; three wind shifts in four hours, gusts about 80 km/h |

Start locations are published for none of the five. The start is therefore
**inferred**: the upwind end of the burnable part of the EFFIS scar for the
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

Fuel model 2 is a standard model, described by Anderson (1982) for open pine
stands with grass and understory. It was chosen here because it fits three
fires, not because fuel loads were measured in Brandenburg pine stands.

## What this cannot show

- **Five fires.** With three tuning fires and two test fires nothing
  statistical can be said. On the test fires the new base scenario is off by a
  factor of four, once too large and once too small.
- **The fires were fought.** The model has no fire-fighting. A model area
  above the reported area is expected and cannot be told apart from a model
  that is simply too fast.
- **Start points are inferred from the scar** and the wind. This builds
  agreement in direction into the comparison, and it places one start where
  some fires had three or four.
- **Reported areas are estimates** made during an incident. Lübtheen's "about
  180 ha at 17:00" and Falkenberg's "850 ha" are single statements, the
  former seen only through a summariser.
- **Land cover is today's.** Scars from 2018 and 2019 have since been cleared,
  replanted or mapped differently.
- **Weather is hourly reanalysis.** At Falkenberg a storm line with gusts of
  about 80 km/h drove the fire; the archive has 30 km/h gusts for that
  afternoon, and the model stays four times too small.
- **No spotting, no barriers narrower than a grid cell.** Beelitz crossed two
  railway lines by spotting; the model crosses them only where the map shows
  burnable ground.
- **The unfavourable scenario** was above every reported area, by a factor of
  2 to 36. It bounds these five fires; whether it bounds the next one is
  unknown, and at Falkenberg the margin was only a factor of two.
- **No hourly progression** exists for any of the fires, so rates of spread,
  flame lengths and arrival times at places are not tested at all.

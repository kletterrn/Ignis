# Spread model · scenario projection, not a forecast of the real fire

The dashboard section **Ausbreitungsmodell** estimates how far a fire could
spread within 3, 6 or 12 hours if nobody fought it. It runs entirely in the
browser, on request, for one of three starting assumptions:

- a hand-set ignition point (starts at the moment of the calculation),
- a satellite thermal observation: its approximate sensor footprint is ignited
  at the overpass time (an unverified starting assumption, not a mapped fire),
- an approved, published perimeter (ignited as mapped; starts at its
  acquisition time when that is less than 24 hours old, otherwise now).

It is an aid for situation assessment, planning and exercises. It has been
compared with five past German forest fires (see "Comparison with past fires"
below). That is a plausibility check on a handful of cases, **not a
validation**, and the model must not replace reconnaissance or the incident
commander's judgement.

## What is calculated

| Step | Method | Code |
| --- | --- | --- |
| Surface fire rate, intensity, flame length | Rothermel (1972) with the Albini (1976) and BEHAVE revisions as documented by Andrews (2018, RMRS-GTR-371); the 13 standard fuel models of Anderson (1982) | `static/firemodel.js` |
| Wind and slope | Vector addition of wind and slope factors, effective wind speed, Rothermel wind limit, length-to-breadth ratio 1 + 0.25 × effective midflame wind (mi/h) | `static/firemodel.js` |
| Wind reduction | 10 m wind → 20 ft (÷ 1.15); open fuels by Albini & Baughman (1979); below a closed canopy a fixed factor (0.2 base, 0.3 unfavourable), which now applies to broadleaf forest only: conifer forest is an open fuel model | `static/firemodel.js` |
| Dead fuel moisture | Equilibrium moisture (Simard 1968) followed with 1 / 10 / 100 h time lags over the preceding days; rain sets fine fuel to 35 % (NFDRS convention). Wetting of the heavier classes is a stated simplification | `static/firemodel.js` |
| Crown fire (unfavourable scenario only) | Van Wagner (1977) initiation threshold with an assumed 2 m canopy base and 100 % foliar moisture. A conifer stand above it is flagged as crown fire and takes the active crown rate of Rothermel (1991), 3.34 × fuel model 10 at 40 % of the 20 ft wind, where that is faster than the surface fire below it. With conifer forest as fuel model 2 the surface rate is usually the faster one, so the flag mostly marks intensity, not extra speed | `static/firemodel.js` |
| Growth over the landscape | Minimum travel time on a square grid (after Finney 2002), 16 neighbours, hourly changing weather, elliptical spread from each cell, half of each step at the source and half at the target cell's rate | `static/spread.js` |
| Isochrones | Marching squares on arrival times; closed GeoJSON rings with holes | `static/spread.js` |
| Land cover | OpenStreetMap vector tiles (OpenMapTiles schema, served by OpenFreeMap), decoded by a small built-in reader | `static/landcover.js` |
| Data loading, scenarios, panel, map layers | | `static/forecast.js` |

Inputs: hourly DWD ICON weather through Open-Meteo for the start location
(wind, gusts, direction, temperature, humidity, precipitation, snow depth; three
days back for the moisture spin-up), Terrain Tiles elevation for slope and
aspect, and mapped land cover. The grid adapts to the result: 15 m cells for a
slow surface fire, up to 100 m cells on at most 20 km × 20 km for a fast run.

## The two scenarios

| | Base | Unfavourable |
| --- | --- | --- |
| Wind | forecast mean wind | a quarter of the way from mean wind to gusts; direction −20°, 0°, +20° (earliest arrival of the three runs) |
| Dead fuel moisture | as calculated | 2 percentage points drier (not below 3 %) |
| Live fuel moisture | herbaceous 90 %, woody 100 % | herbaceous 60 %, woody 80 % |
| Conifer / mixed forest | fuel model 2, timber with grass and understory | fuel model 2; crown fire flagged above the initiation threshold |
| Broadleaf forest | fuel model 8, compact litter | fuel model 9 |
| Heath, scrub, bog | fuel model 5 | fuel model 5 |
| Grassland | fuel model 1, cured short grass | fuel model 1 |
| Arable land | fuel model 1 from June to September, otherwise does not burn (switchable) | same |
| Water, built-up areas, quarries, sand, rock | do not burn | do not burn |

Both scenarios use the same fuels; the unfavourable one differs in weather and
in taking the earliest arrival over three wind directions. It can therefore
not fall behind the base scenario (tested).

Conifer forest was fuel model 9 (needle litter under a closed canopy) in the
first published version, with model 10 and crown fire in the unfavourable
scenario. The comparison with past fires showed that definition to burn about
a tenth of the reported area in pine forest, and the unfavourable scenario to
jump between two regimes depending on whether the crown-fire threshold was
just crossed. Fuel model 2 was chosen because it fits the timed area reports
of three fires best among 40 candidates
([validation/hindcast](validation/hindcast/README.md)); no fuel loads were
measured. It describes an open stand with a grass and herb layer, which many
pine stands on sandy soil have and dense young stands or stands with a bare
needle floor do not. The vector tiles do not distinguish broadleaf from
conifer forest, so the forest type is chosen in the panel and defaults to the
faster conifer assumption. Land without mapped cover counts as grassland.

The flame-length interpretation (direct attack, engines needed, crown fire and
spotting possible, attack at the head ineffective) follows the US fire
characteristics chart of Andrews & Rothermel (1982) and is shown as an
orientation value, not a German tactical standard.

## Operations view

"Einsatzlage" is the default display. It answers the questions a briefing
asks of a spread projection; everything in it is model output for the
unsuppressed scenario, not an observation and not a tactical instruction.

- **Active edge by flame length.** The base scenario's active edge is drawn as
  a band coloured in four steps: under 1.2 m, 1.2-2.4 m, 2.4-3.4 m, above
  3.4 m or crown fire. The flame length comes from the speed at which the
  edge passes each cell (`behaviour` in `static/spread.js`): the slope of the
  arrival-time field gives the speed normal to the edge, capped at the head
  rate of that cell and hour, and Byram's intensity for that speed gives the
  flame length. Head, flanks and rear therefore differ, as they do in
  BehavePlus's flanking and backing outputs. The steps follow the US fire
  characteristics chart (hand tools / engines and water / hard to hold / no
  direct attack at the head). They are not validated for German conditions,
  and they rate flame length only: a fast grass head with low flames is still
  dangerous, which is why the head speed is shown next to them. Edges where
  the fire has stopped (water, built-up land, wet hours) are not drawn as
  active. The unfavourable scenario is a plain amber edge over a light wash.
- **Readout on the map.** Model clock time, the wind of that hour with an
  arrow pointing where it blows to (it follows map rotation), head speed for
  both scenarios, the approximate length of the active base edge and the next
  key moment with the time remaining.
- **Situation at the chosen moment.** Below the slider: length of the active
  edge per flame-length step as text and as a bar, head speed, weather and
  fine-fuel moisture of the hour, and a table of places, numbered main roads
  and railways with the time remaining until the earliest modelled arrival in
  both scenarios. The same targets carry a countdown label on the map and
  change colour once reached.
- **Key moments.** A list to jump to: the wind turning by 30 degrees or more
  or changing by 10 km/h or more (hourly forecast steps), the first time more
  than 4 % of the base edge exceeds 1.2 m and 2.4 m flame length, the first
  crown fire in the unfavourable scenario, and the earliest arrival at up to
  five places and four routes.
- **Limits of these numbers.** Edge lengths count open cell sides scaled by
  pi/4 and are approximations (exact for a circle, up to about a fifth off
  for a straight front). Near the ignition point and at one-cell-wide fronts
  the speed estimate is coarse. For the unfavourable scenario, which is an
  envelope of three wind directions, behaviour is evaluated for the central
  direction. Places are a radius around the mapped centre point; roads and
  railways come from the map's label layer, only numbered or named main roads
  are listed, and none of them stops the model fire. Arrival times exclude
  spotting and fire-fighting.
- The terrain stays at true scale in this view, the camera does not move on
  its own, and playback takes about 24 seconds so the key moments can be read.
  Choosing a key moment moves the model time there in a short eased sweep.

## How the picture is drawn

Both displays are computed per pixel on the graphics card (WebGL 2), at
1024 x 1024 pixels over the part of the grid the fire reaches. Arrival time,
edge speed and flame length are read through a cubic B-spline over 4 x 4
cells, the edge is blended over about one and a half pixels, the active band
fades into the burned area, and the colours of neighbouring flame-length steps
blend over about 0.25 m. Time rings are rounded for drawing (each vertex moved
a quarter of the way towards each neighbour, three passes). The result has no
grid steps and stays smooth when the map is enlarged.

This smoothing is a drawing choice. It can move a drawn edge by up to about
half a grid cell, and it rounds corners the grid model computes as angular.
Every number in the panel, the table and the GeoJSON export comes from the
unsmoothed grid. Browsers without WebGL 2 get the same picture painted on the
processor at 384 x 384 pixels (`paint`, `paintFront` in `static/spread.js`).

## Playback, 3D view and automatic mode

- **Time slider and playback.** Every result can be scrubbed or played from the
  start to the horizon (about 14 seconds, continuous; 12 calm steps when the
  browser asks for reduced motion). In the display "Feuerbild" the fire is painted per pixel from the
  interpolated arrival times (`paint` in `static/spread.js`): a pale-to-red
  glowing front, dark translucent burned area behind it for the base scenario,
  and a light amber wash for the unfavourable scenario. White lines mark the
  time steps of the table. The label gives the clock time and both areas.
- **Flames and smoke** (display "Feuerbild mit Flammen und Rauch"). Particles drawn on a canvas above the map. Two things come
  from the model: flames stand on the cells that burn at the shown minute
  (`timeline` / `burning` in `static/spread.js`), and smoke drifts in the
  direction of the model wind of that hour, flatter and farther in strong wind.
  Everything else is illustration: the size and height of flames, the density,
  rise and reach of the smoke. There is no smoke-dispersion calculation and no
  statement about visibility or air quality.
- **3D view.** "3D-Ansicht" switches the map to terrain, tilts the camera to
  70° and looks along the main direction of spread. The fire picture lies on
  the terrain; flames and smoke rise above it. For this view only, the relief
  is **exaggerated twofold**, shaded and given a hazy horizon, and during
  playback the camera sweeps slowly around the fire and pulls back as it grows
  (until the user moves the map). Exaggeration and camera sweep apply to the
  two "Feuerbild" displays only. The exaggeration is stated in the legend and
  the terrain note; areas and distances are unaffected. Choosing "3D-Gelände"
  in the map's own selector keeps the 1:1 relief.
- **What the picture is not.** The width and glow of the front are a drawing
  choice (at least three grid cells at the mean head speed and 6 % of the
  horizon). They are not a modelled flame height, flame depth or burn-out time.
- **Automatic mode** ("Automatisch für Wärmehinweise", on by default, stored in
  the browser). Selecting a thermal observation outside industrial context
  models it immediately. After each feed update the most significant such
  observation is modelled in the background without moving the map, unless the
  user has chosen a start themselves. The order is: support from a second
  satellite, source confidence, radiative power, recency
  (`mostSignificant` in `static/verification.js`). This is a ranking of
  unverified hints, not a detection of wildfire, and only one observation is
  modelled at a time.

## Not modelled

- Fire-fighting of any kind, including fire breaks created during the incident.
- Spotting. Roads, railways, ditches and other barriers narrower than a grid
  cell. A wide motorway therefore does not stop the modelled fire.
- The actual condition of vegetation: greenness, curing, dead wood, stand age,
  understory, drought stress, ammunition-contaminated areas.
- Local winds, gust fronts, thunderstorm outflows, fire-induced wind.
- Peat and ground fires, smouldering, re-ignition after rain beyond the simple
  rule that a wet fire waits and resumes when fuel dries.
- Uncertainty of the weather forecast beyond the ±20° / gust variation.

A satellite thermal observation is not a confirmed wildfire. Its position is
uncertain by roughly the sensor footprint and it may be minutes to hours old
when it reaches the dashboard. The modelled spread from such a point is a
"what if this is a fire" calculation.

## Verification that has been done

- The fire-behaviour equations reproduce the BehavePlus V6 verification case
  for fuel model 10 (moisture 5 / 7 / 9 / 50 / 150 %, 880 ft/min midflame wind
  across a 25 % slope) within 0.3 %: no-wind rate, wind and slope factors,
  heading rate and direction, effective wind, length-to-breadth ratio and heat
  per unit area. The remaining difference comes from rounding of fuel loads.
  The equations were also compared line by line with the open-source
  BehavePlus implementation `fire-behavior-simulator` (C. Bevins, MIT), which
  is not included or executed.
- All 13 fuel models stay within a plausibility band of the 1982 published
  table (flame length within 12 %; rate of spread within 10 % for dead-fuel
  models and 30 % for models with live fuel, whose formulation changed later).
- The grid simulation reproduces the analytical ellipse for uniform fuel and
  steady wind (head distance within 3 %, area within 10 %), turns with an hourly
  wind shift, runs faster upslope, stops at closed barriers including diagonal
  ones, waits through wet or snow-covered hours, and applies crown fire only
  above the threshold in the listed stands.
- Behaviour at the edge: in uniform fuel and steady wind the head cell
  reproduces the analytical head rate and flame length within 5 %, the flank
  lies within 50 % of the analytical flanking rate and at less than half the
  head's flame length, no cell exceeds the head rate, and crown fire is
  flagged only where the threshold is met. The active edge of a circular fire
  measures within 10 % of its circumference, and an edge stopped at water is
  not counted or drawn as active. The earliest arrival along a road matches
  the arrival time of the cell it crosses. Ring smoothing removes every sharp
  turn from a staircase ring and keeps each vertex within 1.5 cells. The
  shader itself has no automated test; it was compared by eye with the
  processor-painted picture, which is tested.
- Isochrone polygons are closed, correctly oriented and match the counted cell
  area within 8 %; land-cover polygons with holes rasterize correctly; the
  vector-tile reader is tested against hand-encoded tiles.
- Browser runs on 1 December 2026 with real terrain, real land cover and both
  forecast and custom weather, from all three kinds of starting assumption,
  including playback, the fire picture on 3D terrain and automatic selection
  from synthetic observations. The operations view was exercised near Jüterbog
  with custom weather, with a run that does not spread, and with a forecast
  altered in the test browser to turn and freshen the wind after two hours
  (real December weather offered no spread and no wind change to show).

Run the checks with `node --test tests/*.test.cjs`.

## Comparison with past fires

`validation/hindcast` reruns five German forest fires with the dashboard's
code, reanalysis weather of the day, today's land cover and a start inferred
from the mapped scar, and compares the modelled area with areas reported
during the incident. Figures per fire are in
[validation/hindcast/RESULTS.md](validation/hindcast/RESULTS.md); how the
fires were selected, what was left out and what the comparison cannot show is
in [validation/hindcast/README.md](validation/hindcast/README.md).

| | Tuning fires (Treuenbrietzen 2018, Lübtheen 2019, Beelitz 2022) | Test fires (Lübtheen 2023, Falkenberg 2022) |
| --- | --- | --- |
| Base scenario, first published version | typically a factor of 12.5 off; burned 8 % of the reported area | a factor of 33 off; burned 3 % |
| Base scenario, now | a factor of 2.1 off; burns 1.6 times the reported area | a factor of 4 off: 4.1 times too large at Lübtheen 2023, 4 times too small at Falkenberg |
| Unfavourable scenario, now | 4 to 36 times the reported area | 32 times (Lübtheen 2023) and 2 times (Falkenberg) |

"Typically a factor of x off" is the exponential of the mean absolute
logarithmic error over the timed reports. The tuning fires were used to choose
the definitions, so their figures flatter the model; the test fires were run
afterwards and are the fairer indication. All five fires were fought at least
in part, which the model is not, so a modelled area above the report is
expected. At Falkenberg a storm line drove the fire; the hourly weather does
not contain it and the base scenario stays far too small.

## Verification that has not been done

Five fires are too few to state how reliable the model is; on the two fires
not used for tuning the base scenario was wrong by a factor of four. No hourly
record of a real fire front was available, so rates of spread, flame lengths,
the attack classes of the operations view and arrival times at places are
untested. Fuel loads and canopy structure of German stands were not measured;
fuel model 2 for conifer forest is a fit, and it will overestimate dense or
bare-floored stands. The start points of the comparison are inferred from the
scars. It is unknown how often a real fire stays inside the unfavourable
isochrone: it did in these five cases, at Falkenberg by a factor of two only.
Broadleaf forest, heath, grassland and crops were not examined, because no
suitable fire was found. Treat every line on the map as the output of a
calculation with stated assumptions.

## References

Anderson, H. E. (1982). Aids to determining fuel models for estimating fire
behavior. USDA Forest Service GTR INT-122. · Andrews, P. L. (2018). The
Rothermel surface fire spread model and associated developments. RMRS-GTR-371.
· Andrews, P. L. & Rothermel, R. C. (1982). Charts for interpreting wildland
fire behavior characteristics. GTR INT-131. · Albini, F. A. (1976). Estimating
wildfire behavior and effects. GTR INT-30. · Albini, F. A. & Baughman, R. G.
(1979). Estimating windspeeds for predicting wildland fire behavior. RP
INT-221. · Finney, M. A. (2002). Fire growth using minimum travel time methods.
Canadian Journal of Forest Research 32. · Rothermel, R. C. (1972). A
mathematical model for predicting fire spread in wildland fuels. RP INT-115. ·
Rothermel, R. C. (1991). Predicting behavior and size of crown fires in the
Northern Rocky Mountains. RP INT-438. · Simard, A. J. (1968). The moisture
content of forest fuels. · Van Wagner, C. E. (1977). Conditions for the start
and spread of crown fire. Canadian Journal of Forest Research 7.

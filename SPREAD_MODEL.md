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
compared with ten past fires, three German pine-forest fires used to choose the
definitions and seven kept as a test, and with 81 dated satellite detections of
nine of them (see "Comparison with past fires" below). That is a
plausibility check on a small set of cases, **not a validation**, and the model
must not replace reconnaissance or the incident commander's judgement. The
section "When the label 'nicht validiert' could change" lists what would be
needed.

## What is calculated

| Step | Method | Code |
| --- | --- | --- |
| Surface fire rate, intensity, flame length | Rothermel (1972) with the Albini (1976) and BEHAVE revisions as documented by Andrews (2018, RMRS-GTR-371); the 13 standard fuel models of Anderson (1982) | `static/firemodel.js` |
| Wind and slope | Vector addition of wind and slope factors, effective wind speed, Rothermel wind limit, length-to-breadth ratio 1 + 0.25 × effective midflame wind (mi/h) | `static/firemodel.js` |
| Wind reduction | 10 m wind → 20 ft (÷ 1.15); open fuels by Albini & Baughman (1979); below a closed canopy a fixed factor (0.2 base, 0.3 unfavourable), which now applies to broadleaf forest only: conifer forest is an open fuel model | `static/firemodel.js` |
| Dead fuel moisture | Equilibrium moisture (Simard 1968) followed with 1 / 10 / 100 h time lags over the preceding days; rain sets fine fuel to 35 % (NFDRS convention). Wetting of the heavier classes is a stated simplification | `static/firemodel.js` |
| Crown fire (unfavourable scenario only) | Van Wagner (1977) initiation threshold with an assumed 2 m canopy base and 100 % foliar moisture. A conifer stand above it is flagged as crown fire and takes the active crown rate of Rothermel (1991), 3.34 × fuel model 10 at 40 % of the 20 ft wind, where that is faster than the surface fire below it. With conifer forest as fuel model 2 the surface rate is usually the faster one, so the flag mostly marks intensity, not extra speed | `static/firemodel.js` |
| Growth over the landscape | Minimum travel time on a square grid (after Finney 2002), 16 neighbours, hourly changing weather, elliptical spread from each cell, half of each step at the source and half at the target cell's rate | `static/spread.js` |
| Barriers narrower than a cell | Roads, tracks, railways, rivers, streams and ditches from the map, and lines the user draws, each with a width; a move across one is stopped unless the flame length of the front facing it exceeds the width (Wilson 1988) | `static/spread.js` (`barrierIndex`), `static/landcover.js` |
| Spotting (unfavourable scenario) | Maximum spotting distance from a wind-driven surface fire, Albini (1983) as extended by Chase (1984), transcribed from the public-domain BehavePlus code; firebrands cross unburnable gaps and held barriers downwind | `static/firemodel.js` (`spotDistance`), `static/spread.js` |
| Forest type | CORINE Land Cover 5 ha (2018) of the BKG: broadleaf, coniferous or mixed forest where mapped; the user's choice elsewhere | `static/landcover.js` (`forestTypeGrid`) |
| Official warnings | DWD warnings for the start point; warned gusts enter the unfavourable scenario for the warned hours | `static/scenarios.js` (`readWarnings`, `warnedSeries`) |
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
| Roads, railways, watercourses, drawn lines | stop the fire where wider than its flame length | same, but spotting can carry the fire across |
| Gusts | not used | a quarter of the way from mean wind to the gust; in hours with a DWD gust warning the warned gust counts |

Both scenarios use the same fuels; the unfavourable one differs in weather, in
spotting and in taking the earliest arrival over three wind directions. It can
therefore not fall behind the base scenario (tested).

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
conifer forest. The forest type therefore comes from CORINE Land Cover 5 ha
(2018) where that map answers (default "nach Karte"); elsewhere, and when the
map service fails, the panel's choice applies, which defaults to the faster
conifer assumption. Land without mapped cover counts as grassland.

## Barriers, spotting and containment lines

- **Mapped barriers.** Every road, track, railway and watercourse in the
  vector tiles carries an assumed vegetation-free width: motorway 25 m, trunk
  road 15 m, primary 10 m, secondary 8 m, tertiary 6 m, minor road 5 m,
  service road 4 m, track 3 m, railway 8 m, river and canal 15 m, stream 3 m,
  drain 2 m, ditch 1.5 m (`BARRIER_WIDTH` in `static/landcover.js`). Tunnels
  and culverts do not count; footpaths are left out. OpenStreetMap rarely
  records widths, so these are typical German cross-sections, not
  measurements. Rivers wide enough to be mapped as water areas were already
  unburnable.
- **When a barrier holds.** A move of the fire across a barrier is stopped
  unless the flame length of the front facing the barrier exceeds its width.
  Wilson (1988, Canadian Journal of Forest Research 18) found in 113
  experimental grass fires that flame length is a fair estimate of the
  firebreak width a fire breaches by flame contact; his breach probabilities
  for embers and trees nearby are not used. "The front facing the barrier" is
  the elliptical rate perpendicular to it, so a flank running along a road
  meets it with flank intensity, a head with head intensity. Crown fire
  breaches every barrier. In the five German hindcast runs the base fire's flames
  stayed below 2.2 m, so every mapped barrier held in the base scenario there.
- **Resolution.** The tiles carry minor roads and tracks only at zoom 13 to 14.
  A model area larger than about 6 km gets coarser tiles without them; the
  panel says so.
- **Spotting, unfavourable scenario only.** From every burning cell the
  maximum spotting distance is computed from the head flame length and the
  20 ft wind (Albini 1983; Chase 1984; formula transcribed from the
  public-domain BehavePlus library `behave`, file `spot.cpp`), with 15 m tree
  cover assumed downwind of forest and none downwind of open land. Where the
  path downwind crosses unburnable ground or a barrier, the first burnable cell
  beyond it within that distance ignites after the brands' flight time plus
  10 minutes to take hold (an assumption). Spotting into continuous fuel is not
  added: there the surface fire already spreads. Spotting from crown fire
  (Albini, Alexander & Cruz 2012), which reaches farther, is not implemented.
- **Drawn containment lines.** "Sperrlinie zeichnen" lets the user draw lines
  of 5, 10, 20 or 50 m on the map. They act exactly like mapped barriers: they
  hold where wider than the flame length of the front reaching them, and in
  the unfavourable scenario spotting can jump them. The base scenario is also
  run without the lines, and the panel states the difference. Whether a real
  line holds depends on crews, water and time, which the model does not know.
- **Land-cover date.** The panel names the date of the OpenFreeMap tile set
  (OpenStreetMap as of that day) and the share of the forest whose type came
  from CORINE 2018. Both maps describe today, not the vegetation on the day
  of a past fire.

## Weather warnings

For forecast weather the panel asks the DWD GeoServer (layer
`Warnungen_Gemeinden`, open, no key) for warnings in force at the start point
and shows each one that overlaps the run. Where a warning gives a gust figure
("85-105 km/h"), the lowest figure replaces the forecast gust in the warned
hours for the unfavourable scenario. The base scenario keeps the forecast mean
wind. The reason is Falkenberg 2022: a storm line drove the fire, the hourly
weather smooths it away, and the DWD station at Doberlug-Kirchhain, 27 km
east, measured gusts of 71 km/h and a turn from south to north-west at
17:40 UTC where the reanalysis has 22 km/h. This does not make storms
predictable; it makes an official warning visible next to the run.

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
  railways come from the map's label layer and only numbered or named main
  roads are listed. Roads stop the model fire only where they are wider than
  its flame length (see above). Base arrival times exclude spotting; both
  exclude fire-fighting other than drawn lines.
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

- Fire-fighting other than the lines the user draws: no water drops, no
  burn-out, no time for crews to build a line.
- Spotting in the base scenario; spotting from crown fire; spotting into
  continuous fuel. Barrier widths are assumed, not mapped; firebreaks that are
  not in OpenStreetMap are missing.
- The actual condition of vegetation: greenness, curing, dead wood, stand age,
  understory, drought stress, ammunition-contaminated areas.
- Local winds, gust fronts, thunderstorm outflows, fire-induced wind (official
  gust warnings raise the unfavourable scenario's gusts, nothing more).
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
  shader is checked automatically (`tests/webgl.test.cjs`): headless Chrome
  with software rendering draws a synthetic run with the shader and with the
  processor painter; the drawn areas must overlap by at least 90 % and the
  colours differ by less than 40 of 255 on average, in both displays
  (measured: 92 to 99 % overlap, 2.5 to 6 colour difference).
- Barriers and spotting (`tests/barriers.test.cjs`): the spotting distance
  matches a hand calculation of the Albini/Chase equations; a barrier twice
  the flame length holds the head, a third of it does not; a barrier along the
  direction of spread holds the flank at half the head's flame length; a gap
  narrower than the spotting distance is crossed only with spotting, a wider
  one never; drawn lines hold in the shared scenario run; roads, railways and
  watercourses are read from vector tiles with their widths, tunnels not;
  forest type is read from the CORINE legend colours.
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

`validation/hindcast` reruns past fires with the dashboard's code, reanalysis
weather of the day, today's land cover and a start that is documented
(Deurnsche Peel) or inferred from the mapped scar, and compares the modelled
area with areas reported during the incident and the modelled timing with
dated satellite detections. Figures per fire are in
[validation/hindcast/RESULTS.md](validation/hindcast/RESULTS.md); how the
fires were selected, what was left out and what the comparison cannot show is
in [validation/hindcast/README.md](validation/hindcast/README.md).

**Fires.** Three tuning fires, used to choose the definitions of 1 December
2026: Treuenbrietzen 2018, Lübtheen 2019 and Beelitz 2022 (German pine
forest). Seven test fires with ten timed reports, none used to choose
anything: Lübtheen 2023 and Falkenberg 2022 (run after the definitions of
1 December were chosen) and five added on 3 December 2026: Deurnsche Peel
and Meinweg (NL, 2020; heath, purple moor grass, birch, pine), Wareham Forest
(UK, 2020; lowland heath and conifers), Hohes Venn (BE, 2026; bog with moor
grass) and the first day of Bohemian Switzerland (CZ, 2022; spruce and pine).
The
Lübtheen 2019 reports were checked against an independent source: 35 ha at
15:00 and 432 ha at 23:00 hold; "about 180 ha at 17:00" had no clock time and
was dropped.

| Base scenario, typical factor off (bias factor) | Tuning fires, 5 reports | Test fires, 10 reports |
| --- | --- | --- |
| First published version | 13.3 (0.08) | 6.0 (0.34) |
| 1 December 2026 (fuel model 2) | 2.0 (1.54) | 3.9 (1.67) |
| Now (barriers, forest type from CORINE) | 1.8 (1.15) | 3.7 (1.12) |

"Typically a factor of x off" is the exponential of the mean absolute
logarithmic error over the timed reports, every fire weighted equally; the
bias factor is above 1 when the model burns more than reported. On the test
fires the barriers lowered the error and the bias, but fewer reports fall
within a factor of three (6 → 4 of 10): Deurnsche Peel improved from 2.8
times to 0.75 times the report (a canal holds the model fire), Hohes Venn got
worse (0.54 → 0.15 times after 26.6 hours), because drainage ditches in the
bog hold the base fire; in August many of them are dry. Ignoring ditches would
give 476 ha instead of 233 ha there against 1,600 ha reported; the definition
was not changed after seeing this, so the test fires stay untouched by tuning.
Only 2 of 10 test reports lie within a factor of two.

The unfavourable scenario was above every one of the 15 reported areas, by a
factor of 1.7 to 110 (typically 12).

**Timing against satellites.** 81 dated MODIS and VIIRS detections lie on the
scars of nine fires within the run (NASA FIRMS yearly country files; none yet
for 2026). By the time of each overpass the base scenario had reached 47 % of
them and the unfavourable scenario 79 %; in the first three hours only 35 %
and 72 %. Early in a fire the unfavourable isochrone is therefore not a safe
outer bound: real fires were seen where the model had not yet arrived. Part of
this is the start: three fires were detected before the outbreak time used
(Lübtheen 2019 at 12:32 local, twelve minutes before the emergency call;
Treuenbrietzen 2018 and Deurnsche Peel 2020 likewise), and inferred start
points lie at one end of the scar. Later in the runs the unsuppressed model is
ahead of the fought fires, as expected.

**Sensitivity: station wind.** With the wind of the DWD station
Doberlug-Kirchhain instead of the reanalysis, Falkenberg 2022 burns 282 ha
instead of 200 ha after 7 hours against 850 ha reported. Missing gusts explain
part of the gap, not all of it.

## Verification that has not been done

No hourly record of a real fire front was available, so rates of spread,
flame lengths, the attack classes of the operations view and arrival times at
places are tested only through the coarse satellite timing above. Fuel loads
and canopy structure of German stands were not measured; fuel model 2 for
conifer forest is a fit, and it overestimates dense or bare-floored stands.
Barrier widths are assumptions. The start points are inferred from the scars
for nine of ten fires. Broadleaf forest and arable land were not examined
because no suitable fire was found. Treat every line on the map as the output
of a calculation with stated assumptions.

## When the label "nicht validiert" could change

The label stays until all of the following hold; none of them does today.

| Criterion | Needed | Now (3 December 2026) |
| --- | --- | --- |
| Independent test fires | at least 20 fires not used for any choice of definitions, covering pine, broadleaf, heath and grass, each with a documented start time and place | 7 test fires, 1 with a documented start place, no broadleaf forest |
| Area of the base scenario | at least two thirds of the timed reports on test fires within a factor of 2, bias factor between 0.5 and 2 | 2 of 10 within a factor of 2; bias 1.12 |
| Outer bound | the unfavourable isochrone contains at least 90 % of dated satellite detections at their overpass time and is above at least 90 % of reported areas, on test fires | above 10 of 10 reported areas; contains 79 % of detections overall, 72 % in the first three hours |
| Progression | at least five fires with mapped perimeters over time (airborne infrared or drone) to test rate of spread and arrival times | none |
| Inputs | fuel assignments for German stands reviewed with forestry and fire-service experts; barrier widths checked against mapped widths | not done |
| Use | a fixed evaluation protocol published before the test, and a decision by a responsible authority on who may use the output for which decision | not done |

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
Northern Rocky Mountains. RP INT-438. · Albini, F. A. (1983). Potential spotting
distance from wind-driven surface fires. RP INT-309. · Chase, C. H. (1984).
Spotting distance from wind-driven surface fires: extensions of equations for
pocket calculators. RN INT-346. · Wilson, A. A. G. (1988). Width of firebreak
that is necessary to stop grass fires: some field experiments. Canadian
Journal of Forest Research 18: 682-687. · Simard, A. J. (1968). The moisture
content of forest fuels. · Van Wagner, C. E. (1977). Conditions for the start
and spread of crown fire. Canadian Journal of Forest Research 7.

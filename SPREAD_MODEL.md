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
compared with 22 past fires, ten used to choose the definitions and twelve
control fires run once afterwards, and with dated satellite detections of
sixteen of them (see "Comparison with past fires" below). On the control fires
the base scenario is typically a factor of 4.9 off and only 4 of 17 reports lie
within a factor of two. That is a plausibility check on a small set of cases,
**not a validation**, and the model
must not replace reconnaissance or the incident commander's judgement. The
section "When the label 'nicht validiert' could change" lists what would be
needed.

## What is calculated

| Step | Method | Code |
| --- | --- | --- |
| Surface fire rate, intensity, flame length | Rothermel (1972) with the Albini (1976) and BEHAVE revisions as documented by Andrews (2018, RMRS-GTR-371); the 13 standard fuel models of Anderson (1982) | `static/firemodel.js` |
| Wind and slope | Vector addition of wind and slope factors, effective wind speed, Rothermel wind limit, length-to-breadth ratio 1 + 0.25 × effective midflame wind (mi/h) | `static/firemodel.js` |
| Wind reduction | 10 m wind → 20 ft (÷ 1.15); open fuels by Albini & Baughman (1979); below a closed canopy a fixed factor (0.2 base, 0.3 unfavourable), which now applies to broadleaf forest only: conifer forest is an open fuel model | `static/firemodel.js` |
| Live fuel and curing | Relative greenness from MODIS NDVI composites served by NASA GIBS (Burgan & Hartford 1993); live herbaceous moisture 30 + 90 g %, live woody 60 + 90 g %, cured share of the herbaceous load 1 − g (Burgan, Klaver & Klaver 1998; Scott & Burgan 2005). The signal only makes fuel drier than the fixed values | `static/vegetation.js`, `static/scenarios.js` (`liveFuelOf`), `static/firemodel.js` (`fuelBed`) |
| Dead fuel moisture | Equilibrium moisture (Simard 1968) followed with 1 / 10 / 100 h time lags over the preceding days; rain sets fine fuel to 35 % (NFDRS convention). Wetting of the heavier classes is a stated simplification | `static/firemodel.js` |
| Crown fire (unfavourable scenario only) | Van Wagner (1977) initiation threshold with an assumed 2 m canopy base and 100 % foliar moisture. A conifer stand above it is flagged as crown fire and takes the active crown rate of Rothermel (1991), 3.34 × fuel model 10 at 40 % of the 20 ft wind, where that is faster than the surface fire below it. With conifer forest as fuel model 2 the surface rate is usually the faster one, so the flag mostly marks intensity, not extra speed | `static/firemodel.js` |
| Growth over the landscape | Minimum travel time on a square grid (after Finney 2002), 16 neighbours, hourly changing weather, elliptical spread from each cell, half of each step at the source and half at the target cell's rate | `static/spread.js` |
| Barriers narrower than a cell | Roads, tracks, railways, rivers and streams from the map, and lines the user draws, each with a width; a move across one is stopped unless the flame length of the front facing it exceeds the width (Wilson 1988). Ditches and drains do not count | `static/spread.js` (`barrierIndex`), `static/landcover.js`, `static/scenarios.js` (`ignoreBarriers`) |
| Spotting (unfavourable scenario) | Maximum spotting distance from a wind-driven surface fire, Albini (1983) as extended by Chase (1984), and from torching trees where the stand is in crown fire, Albini (1979); both transcribed from the public-domain BehavePlus code; firebrands cross unburnable gaps and held barriers downwind | `static/firemodel.js` (`spotDistance`, `torchingSpotDistance`), `static/spread.js` |
| Fire-fighting (third reading) | Line built at the edge from the forces' arrival at the production rates of the NWCG Fireline Handbook (PMS 410-1, 2004), only where flames allow direct attack (Andrews & Rothermel 1982); contained when the line built equals the active edge (after Fried & Fried 1996) | `static/spread.js` (`contain`), `static/scenarios.js` (`suppressionRun`) |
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
| Live fuel moisture | herbaceous 90 %, woody 100 %, no curing; drier where satellite greenness says so | herbaceous 60 %, woody 80 %; greenness taken 0.2 lower |
| Conifer / mixed forest | fuel model 2, timber with grass and understory | fuel model 2; crown fire flagged above the initiation threshold |
| Broadleaf forest | fuel model 8, compact litter | fuel model 9 |
| Heath, scrub | fuel model 5 | fuel model 5 |
| Wetland (bog, marsh, reed; untyped wetland) | fuel model 3, tall grass | fuel model 3 |
| Grassland | fuel model 1, cured short grass | fuel model 1 |
| Arable land | fuel model 1 from June to September, otherwise does not burn (switchable) | same |
| Water, built-up areas, quarries, sand, rock | do not burn | do not burn |
| Roads, railways, rivers, streams, drawn lines | stop the fire where wider than its flame length; ditches and drains do not | same, but spotting (from surface fire and from torching trees) can carry the fire across |
| Gusts | not used | a quarter of the way from mean wind to the gust; in hours with a DWD gust warning the warned gust counts |

Both scenarios use the same fuels; the unfavourable one differs in weather, in
live fuel, in spotting and in taking the earliest arrival over three wind
directions. It can therefore not fall behind the base scenario (tested). A
third reading, the base scenario with fire-fighting, is computed next to them
(see "Fire-fighting as a third reading"); it never replaces them.

**Changes of 3 December 2026 and their reasons.** Each was measured on its own
on the ten tuning fires ([validation/hindcast/STEPS.md](validation/hindcast/STEPS.md)).

- *Ditches and drains no longer barriers.* They are usually vegetated to the
  edge and dry in the fire season, so they are no fuel-free gap of the kind
  Wilson (1988) measured. Seen at Hohes Venn, where drainage ditches in the bog
  held the base fire (0.15 times the reported area after 26.6 hours).
- *Wetland as fuel model 3 (tall grass).* The layer that carries fire in the
  degraded raised bogs and marshes of the region is purple moor grass (*Molinia
  caerulea*), reed or sedge with the dead leaves of earlier years, as the
  Deurnsche Peel investigation and the Hohes Venn reports describe; fuel model
  5 (young green shrubs under 2 ft, Anderson 1982) does not describe it. The
  vector tiles almost never give the wetland type, so every wetland counts as
  tall grass except mapped wet meadows (grassland) and mud or tidal flats (not
  burnable). Wooded swamps are usually also mapped as wood, which is drawn over
  the wetland.
- *Live fuel from satellite greenness* (next section).
- *Spotting from torching trees* (below).
- *Net load by size class.* The Rothermel equations weight the net fuel load
  by size class (Rothermel 1972; Andrews 2018). The code weighted by area,
  which is the same as long as every particle has a class of its own, as in the
  13 standard models. Cured herbaceous fuel shares the finest class with the
  1 h fuel, so the weighting now follows the size classes. The BehavePlus
  reference case and the 13 standard models are unchanged.

## Vegetation state on the day

The fuel models describe a fixed state of the plants. The state on the day comes
from the MODIS vegetation index (NDVI) of NASA's Terra satellite, which NASA
GIBS serves as map tiles: open data, no key or account, `Access-Control-Allow-Origin: *`
(checked 3 December 2026), colour map published with the layer
(`MODIS_L3_NDVI.xml`) and read back exactly.

- **Relative greenness** (Burgan & Hartford 1993, GTR INT-297): for every
  pixel on a 250 m lattice within 3 km of the start, (NDVI now − lowest NDVI)
  / (highest − lowest NDVI) over the monthly composites of the two years before
  (layer `MODIS_Terra_L3_NDVI_Monthly`, MOD13A3, zoom 7). "Now" is the newest
  16-day composite (`MODIS_Terra_L3_NDVI_16Day`, MOD13A1, zoom 8) whose period
  has ended, in the hindcast the one that ended before the fire day. Pixels that
  never reach NDVI 0.3 (water, bare ground, built-up land) or vary by less than
  0.1 are left out; the area value is the median.
- **Live fuel moisture and curing.** Burgan, Klaver & Klaver (1998, Fire
  Potential Index) take relative greenness g as the share of the live load that
  is still live. Scott & Burgan (2005, GTR-153) move live herbaceous load to
  dead fuel in proportion (120 − M_herb) / 90, fully cured at 30 % moisture
  and green from 120 %. Both agree for M_herb = 30 + 90 g and a cured share of
  1 − g; the cured part burns as dead fuel with the herbaceous surface-to-volume
  ratio and the 1 h moisture. Live woody moisture spans Scott & Burgan's "very
  low" to "high" live moisture scenarios, M_woody = 60 + 90 g. The unfavourable
  scenario takes g 0.2 lower (composite up to three weeks old, mixed pixels;
  an assumption, not fitted).
- **Only ever drier.** A pixel of 500 m to 1 km over forest sees mostly the
  canopy. A low greenness shows drought or cured grass; a high one does not
  prove a moist understory. The live moisture is therefore the lower of the
  signal and the fixed values (90 / 100 % base, 60 / 80 % unfavourable). The
  first version let a green signal make fuel moister; on the tuning fires that
  lowered the unfavourable scenario's reach of satellite detections from 78 %
  to 71 %, because green bogs and forests became wetter than the fixed
  assumption.
- **Where it matters.** Only fuels with live load react: fuel model 2 (pine
  forest, herbaceous layer) and 5 (heath, woody). Grass (model 1) and tall
  grass (model 3) are dead fuel throughout.
- **In the browser** the tiles come straight from NASA GIBS; the collector is
  not involved and no secret is needed. When GIBS does not answer, the fixed
  values apply and the panel and the system status say so. Composites that
  cannot exist yet are not requested (the newest 16-day period 12 days, a
  month 40 days after its end; the month GIBS lacks, April 2025).
- **Limits.** The value describes the surroundings of the start, not each
  cell. NDVI saturates over dense canopy and is lowered by snow in winter
  (which raises the greenness of the following months). Terra is an old
  satellite; its successor products (VIIRS NDVI on GIBS) would need their own
  record. Relative greenness is not a measured live fuel moisture.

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
  added: there the surface fire already spreads.
- **Spotting from torching trees, unfavourable scenario.** Where a stand is in
  crown fire (above the Van Wagner threshold), its cells throw firebrands up to
  the larger of the surface distance and the torching-tree distance of Albini
  (1979, GTR INT-56; BehavePlus `spot.cpp`,
  `calculateSpottingDistanceFromTorchingTrees`): flame height and duration of a
  group of torching trees, lofting height, then the same flat-terrain drift as
  for surface fire. Albini's species do not include Scots pine; the
  coefficients of lodgepole pine, the nearest two-needle pine of his list, are
  used, with an assumed group of ten trees of 25 cm diameter and 20 m height
  (a mature pine stand on poor sandy soil) and 15 m tree cover downwind. At
  30 km/h open wind this gives about 0.8 km, against 0.2 to 0.6 km from a
  surface fire with 1 to 3 m flames. Like surface spotting, the brands land
  only beyond a gap or a held barrier: igniting at the maximum distance inside
  continuous fuel made the fire leapfrog at that distance (on the tuning fires
  the unfavourable scenario became typically 28 instead of 17 times the
  reported area), and the distance is an upper limit, not where brands
  usually land. Spotting from an active crown fire's plume (Albini, Alexander &
  Cruz 2012), which can reach several kilometres, is not implemented.
- **Drawn containment lines.** "Sperrlinie zeichnen" lets the user draw lines
  of 5, 10, 20 or 50 m on the map. They act exactly like mapped barriers: they
  hold where wider than the flame length of the front reaching them, and in
  the unfavourable scenario spotting can jump them. The base scenario is also
  run without the lines, and the panel states the difference. Whether a real
  line holds depends on crews, water and time; the third reading below adds
  time and forces, not water.
- **Land-cover date.** The panel names the date of the OpenFreeMap tile set
  (OpenStreetMap as of that day) and the share of the forest whose type came
  from CORINE 2018. Both maps describe today, not the vegetation on the day
  of a past fire. The satellite greenness (above) describes the vegetation on
  the day, not its type.

## Fire-fighting as a third reading

"Brandbekämpfung als dritte Lesart" (on by default) computes when the forces
entered could contain the base fire. It is shown as its own column and a
dashed green outline next to the unsuppressed scenarios, never instead of them.

- **Input.** First attack (engines and the minute they arrive), reinforcement
  (engines, minute) and 20-person hand crews (number, minute). Defaults: two
  engines after 15 minutes, six more after an hour, no hand crews.
- **Production rates.** NWCG Fireline Handbook, PMS 410-1 (2004), Appendix A:
  "Line production rates for initial action by engine crews", column for crews
  of five or more (a German Löschgruppe has nine), and "Sustained line
  production rates of 20-person crews", type II. In chains per hour (1 chain =
  20.1168 m), by fuel model as the model uses them: engines 40 (grass, model 1),
  25 (pine with grass, 2), 16 (tall grass, 3), 20 (heath, 5), 60 (broadleaf
  litter, 8 and 9, the handbook's hardwood value); hand crews 18, 16, 3, 4 and
  24. A group works at the rate of the fuel along the part of the edge it may
  attack, weighted by length (`PRODUCTION` in `static/spread.js`).
- **Where forces can attack.** Directly at the edge only where its flame
  length is below 2.4 m for engines and 1.2 m for hand tools, the limits of the
  fire characteristics chart (Andrews & Rothermel 1982) the operations view
  already uses; never at crown fire.
- **Containment.** After Fried & Fried (1996, Forest Science 42: containment
  as a race between line building and perimeter growth): contained at the first
  five-minute step at which the line built since the forces arrived is as long
  as the active edge of the unsuppressed base fire and no more than 2 % of that
  edge is too hot to attack. From then on the reading keeps the area reached.
- **What makes it optimistic or pessimistic.** The active edge of the
  unsuppressed fire is longer than that of a fire being fought, which delays
  containment. Working the other way: the handbook's rates are higher than crews
  achieved in a field study (Broyles 2011, SDTDC 1151 1805); water supply,
  approach, terrain, line that does not hold, spot fires behind the line, and
  aircraft are not modelled. **In the hindcast the reading was far too
  optimistic:** with the default forces it contained 20 of the 22 fires within
  25 to 90 minutes (the other two, Biebrza 2025 and Hohes Venn 2023, after
  about 2.5 hours), while the real fires grew to many times that
  (validation/hindcast/RESULTS.md). The fires in the
  set are those that escaped the first attack, and several could not be
  attacked directly because of ammunition; a fire that was caught early does
  not appear in EFFIS. The panel states this.
- **What it is not.** No tactic, no indirect attack, burn-out or water drops,
  no statement about whether a real line holds. A planning aid for "how many
  forces by when would be needed in this model", not an operations plan.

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

- Fire-fighting beyond drawn lines and the third reading's line building: no
  water drops, no burn-out, no indirect attack, no water supply or approach.
- Spotting in the base scenario; spotting from an active crown fire's plume;
  spotting into continuous fuel. Barrier widths are assumed, not mapped;
  firebreaks that are not in OpenStreetMap are missing.
- The condition of vegetation beyond the area greenness: dead wood, stand age,
  understory, drought stress of single stands, ammunition-contaminated areas.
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

- Crown spotting, curing, vegetation and suppression (`tests/suppression.test.cjs`):
  the torching-tree distance matches a hand calculation of Albini's equations;
  curing raises the rate of fuel model 2 and leaves models without herbaceous
  load unchanged; torching trees carry a fire across a 600 m gap that surface
  spotting cannot cross; enough forces contain a fire, too few or none do not,
  hot edges cannot be lined and hand crews build nothing above 1.2 m flames;
  the suppressed reading never burns more than the unsuppressed run; the GIBS
  colour map is read back exactly; the composite used always ended before the
  start; greenness from synthetic composites comes out as constructed; a green
  signal never makes fuel moister than the fixed values.
- Browser run on 3 December 2026 (local GitHub Pages build, custom weather near
  Beelitz, 6 hours): vegetation signal loaded from GIBS (composite 1-16
  November 2026, greenness 0.69, shown in the panel and the system status),
  crown fire with 148 torching-tree spot fires drawn in red, third reading
  contained after 1:35 h at 129 ha with its outline on the map; no console
  errors.

Run the checks with `node --test tests/*.test.cjs`.

## Comparison with past fires

`validation/hindcast` reruns past fires with the dashboard's code, reanalysis
weather of the day, today's land cover (in Germany with the forest of the fire
year from CORINE 2018), the vegetation greenness of the composite before the
fire and a start that is documented (Deurnsche Peel) or inferred from the
mapped scar, and compares the modelled area with areas reported during the
incident and the modelled timing with dated satellite detections. The rules
were fixed in [validation/hindcast/PROTOCOL.md](validation/hindcast/PROTOCOL.md)
before any definition was changed; figures per fire are in
[RESULTS.md](validation/hindcast/RESULTS.md), each change on its own in
[STEPS.md](validation/hindcast/STEPS.md), selection and limits in
[README.md](validation/hindcast/README.md).

**Split.** Ten *tuning* fires (the three German pine fires of 1 December and
the seven former test fires, which were looked at fire by fire when the error
was diagnosed). Twelve *control* fires, admitted and committed after the
definitions were frozen (commit bd4c24f) and run once: Dunwich Heath 2026,
Thursley Common 2020, Chobham Common 2020, Marsden Moor 2019 and the New Forest
2026 (UK heath and moor), Mariapeel 2022, Weerter- en Budelerbergen 2026 and
't Harde 2026 (NL bog and heath), Hohes Venn near Eupen 2023 (BE, moor grass),
Międzyleś 2026 and Biebrza 2025 (PL, pine and grass/reed), Babben-Birkwalde
2025 (DE, pine). No German fire beyond Babben and no broadleaf fire met the
admission rules; most German fires with an EFFIS outline lie on
ammunition-contaminated land and have no public clock time.

| Base scenario | Tuning, 10 fires, 15 reports | Control, 12 fires, 17 reports |
| --- | --- | --- |
| Definitions of 3 Dec (same inputs): typical factor, bias, within ×2 | 3.0, 1.10, 6 of 15 | 5.15, 0.81, 5 of 17 |
| Definitions now | 2.94, 1.55, 7 of 15 | 4.87, 2.04, 4 of 17 |

"Typically a factor of x off" is the exponential of the mean absolute
logarithmic error over the timed reports, every fire weighted equally; the
bias factor is above 1 when the model burns more than reported.

**On the control fires the changes did not improve the base scenario.** The
typical error fell slightly (5.15 → 4.87), but the fires the 3 December
definitions burned too small now burn too large: fewer reports lie within a
factor of two (5 → 4 of 17) and the bias moved from 0.81 to 2.04. Wetland as
tall grass turned Biebrza 2025 (0.06 → 2.9 times the report) and Hohes Venn
2023 (0.50 → 2.8) from far too small into too large; curing made Thursley
(0.65 → 2.6) and Dunwich (0.28 → 5.1) too large; Marsden improved
(0.38 → 0.72). The worst control errors are Międzyleś (104 times "more than
10 ha" after 6.4 hours, a pine fire that reached 300 ha), Babben (9.5 times),
Chobham (4.9 times after 30 hours) and the New Forest (0.03 times). On the
tuning fires, where the changes were chosen, the error fell a little (3.0 →
2.94, 6 → 7 of 15 within a factor of two) and Hohes Venn 2026 went from 0.15
to 1.66 times the report after 26.6 hours, while Meinweg (12 → 19.5 times)
and Lübtheen 2023 (3.7 → 5.3) got worse. As a matter of record and not as a
choice: the first published definitions (needle litter for pine) came closest
on the control fires (typical factor 2.5, 7 of 17 within a factor of two);
switching back now would be tuning on the control fires.

**Outer bound.** The unfavourable scenario exceeded every reported area (15 of
15 tuning, 17 of 17 control), now typically by a factor of 17 and 30. It
reached 85 % of 69 dated detections on the seven control fires that FIRMS
files cover (64 % with the 3 December definitions), 72 % of the 7 in the first
three hours; on the tuning fires 82 % (78 %), in the first three hours 75 %
(71 %). Below the 90 % the criterion asks.

**Fire-fighting reading.** With the fixed standard response (two engines after
15 minutes, six after an hour) the third reading was far too small: typical
factor 18 (tuning) and 25 (control), bias 0.06 and 0.05. Only 3 of 17 control
reports lie within a factor of two (Biebrza 2025 twice, Hohes Venn 2023). The
fires in the set escaped the first attack; the reading is an optimistic
planning figure, as the panel says.

**Timing and start.** Satellites saw several fires before the outbreak time
used; the start now follows them (PROTOCOL.md rule 1). Lübtheen 2019 starts 12
minutes earlier, Bohemian Switzerland 5 hours earlier (VIIRS at night),
Treuenbrietzen 3 minutes. Start points remain inferred from the scar for 21 of
22 fires.

**Sensitivity: station wind.** With the wind of the DWD station
Doberlug-Kirchhain instead of the reanalysis, Falkenberg 2022 burns 456 ha
instead of 275 ha after 7 hours against 850 ha reported; missing gusts explain
part of that gap, not all of it.

## Verification that has not been done

No hourly record of a real fire front was available, so rates of spread,
flame lengths, the attack classes of the operations view and arrival times at
places are tested only through the coarse satellite timing above. Fuel loads
and canopy structure of German stands were not measured; fuel model 2 for
conifer forest and fuel model 3 for wetland are choices, not measurements.
Barrier widths are assumptions. The start points are inferred from the scars
for 21 of 22 fires. Broadleaf forest and arable land were not examined because
no suitable fire was found. The production rates of the fire-fighting reading
are US handbook values, not German ones, and the reading was tested only
against fires that escaped the first attack. The vegetation signal was not
compared with any field measurement of live fuel moisture. Treat every line on
the map as the output of a calculation with stated assumptions.

## When the label "nicht validiert" could change

The label stays until all of the following hold; none of them does today.
Results of 3 December 2026 on the twelve control fires (RESULTS.md, "Published
criteria, evaluated").

| Criterion | Needed | Now (3 December 2026, control fires) | Can open data get there? |
| --- | --- | --- | --- |
| Independent test fires | at least 20 fires not used for any choice of definitions, covering pine, broadleaf, heath and grass, each with a documented start time and place | 12 control fires with documented start time, none with a documented start place (all inferred); pine, heath, bog and grass, no broadleaf | Not with the sources found: most German fires with an EFFIS outline have no public clock time or place, and no broadleaf fire qualified. Needs incident records of fire services (alarm time and coordinates) |
| Area of the base scenario | at least two thirds of the timed reports on test fires within a factor of 2, bias factor between 0.5 and 2 | 4 of 17 within a factor of 2 (24 %); bias 2.04 | Not met; the reports are of fought fires, the base scenario is unsuppressed |
| Outer bound | the unfavourable isochrone contains at least 90 % of dated satellite detections at their overpass time and is above at least 90 % of reported areas, on test fires | above 17 of 17 reported areas; 85 % of 69 detections (72 % of 7 in the first three hours) | Partly: the area half is met, the detection half is not |
| Progression | at least five fires with mapped perimeters over time (airborne infrared or drone) to test rate of spread and arrival times | none | No: needs perimeter records from fire services, police helicopters or airborne infrared |
| Inputs | fuel assignments for German stands reviewed with forestry and fire-service experts; barrier widths checked against mapped widths | not done | No: needs the experts |
| Use | a fixed evaluation protocol published before the test, and a decision by a responsible authority on who may use the output for which decision | protocol published before the control run (PROTOCOL.md, commit bd93f36); no authority decision | Half: the protocol exists; the decision is an authority's |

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
and spread of crown fire. Canadian Journal of Forest Research 7. · Albini,
F. A. (1979). Spot fire distance from burning trees: a predictive model. GTR
INT-56. · Burgan, R. E. & Hartford, R. A. (1993). Monitoring vegetation
greenness with satellite data. GTR INT-297. · Burgan, R. E., Klaver, R. W. &
Klaver, J. M. (1998). Fuel models and fire potential from satellite and surface
observations. International Journal of Wildland Fire 8: 159-170. · Scott, J. H.
& Burgan, R. E. (2005). Standard fire behavior fuel models: a comprehensive set
for use with Rothermel's surface fire spread model. RMRS-GTR-153. · Fried,
J. S. & Fried, B. D. (1996). Simulating wildfire containment with realistic
tactics. Forest Science 42: 267-281. · National Wildfire Coordinating Group
(2004). Fireline Handbook, PMS 410-1, Appendix A (production tables). ·
Broyles, G. (2011). Fireline production rates. USDA Forest Service, San Dimas
Technology and Development Center, 1151 1805-SDTDC. · Behave library (Missoula
Fire Sciences Laboratory, public domain), `spot.cpp`:
https://github.com/firelab/behave. · NASA GIBS, MODIS Terra vegetation index
layers: https://gibs.earthdata.nasa.gov/.

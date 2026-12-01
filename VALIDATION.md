# Ignis pilot validation · updated 1 December 2026

This is an implemented field-pilot platform, with significant detection and field-validation limits. It is not an operational wildfire warning system.

## Hindcast of past fires and public-site check · 1 December 2026

**Spread model against five fires.** `validation/hindcast` runs the dashboard's own model code in Node with archived weather, terrain, today's land cover and EFFIS scars; figures per fire are in [validation/hindcast/RESULTS.md](validation/hindcast/RESULTS.md), method and limits in [validation/hindcast/README.md](validation/hindcast/README.md).

- Fifteen fires were researched. Five have a documented clock time of the outbreak and a usable EFFIS outline: Treuenbrietzen 2018, Lübtheen 2019 and Beelitz 2022 (used for tuning), Lübtheen 2023 and Falkenberg/Elster 2022 (kept back as a test). Ten were left out and are listed with the reason. No start location is published for any of the five; the start is inferred as the upwind end of the scar.
- **Before**, the base scenario (conifer forest as needle litter, fuel model 9) burned 8 % of the reported area on the tuning fires and 3 % on the test fires. At Treuenbrietzen it reached 9 ha after 8 hours against 334 ha.
- **Change:** conifer forest is now fuel model 2 (timber with grass and understory) in both scenarios; the unfavourable scenario keeps its drier fuel and ±20° wind directions, moves its wind a quarter instead of half of the way to the gusts, and flags crown fire above the threshold instead of switching to another fuel. This was the best of 40 candidate definitions on the tuning fires (`validation/hindcast/SWEEP.txt`).
- **After**, the base scenario is typically a factor of 2.1 off on the tuning fires (it burns 1.6 times the reported area) and a factor of 4 off on the test fires: 413 ha against about 100 ha at Lübtheen 2023 after 9 hours, and 215 ha against 850 ha at Falkenberg after 7 hours, where a storm line with gusts of about 80 km/h drove the fire and the archived weather has 30 km/h. The unfavourable scenario was above the reported area in all eight timed reports, by a factor of 2 to 36.
- **Still wrong or unknown:** the fires were fought and the model is not; reported areas are rough; land cover is today's; five fires allow no statement about reliability; rates of spread, flame lengths and arrival times were not tested because no hourly record of a fire front exists; broadleaf forest, heath and crops were not examined. The panel keeps the label "nicht validiert".
- Checks: 42 JavaScript tests (12 new since the first spread-model commit, of which 5 for feed freshness came with the collector change), among them: the unfavourable run never falls behind the base run in six weather and fuel combinations, crown fire in a grass-rich stand is flagged without lowering the surface rate, the comparison measures and the elevation-tile reader are tested on synthetic data, and the stored results must belong to the shipped scenario definitions. The BehavePlus verification case is unchanged and passes.

**Public site without a visitor key.** Checked on 1 December 2026: the repository holds the secrets `FIRMS_MAP_KEY` and `IGNIS_COLLECTOR_TOKEN` and the variable `IGNIS_SITE_URL`; every collector run among the last 25 workflow runs succeeded; the cloud API returned 14 thermal observations of the last 24 hours and five weather points to an anonymous request. The published page nevertheless showed "Satellitendaten nicht verfügbar" with dashes, because data older than 45 minutes was treated as missing; with the freshness change it shows the observations with their age ("vor 5 Std."). The Pages build was served locally with live public data (`python -m scripts.preview_pages`) and checked at desktop (1280 px) and phone width (375 px), each with a full 12- or 6-hour calculation near Treuenbrietzen under a custom weather scenario (December weather offers no spread) and its playback; no console errors, no horizontal overflow. Fixed for first-time visitors: a short note on what a thermal hint is and the emergency number; no model legend and no area table when a start cannot burn; on phones the point legend no longer lies under the scale bar and the attribution. Not fixed: GitHub starts the collector only every few hours, so the public data is usually hours old (see README, "Erfassungstakt").

## Spread model increment · 1 December 2026

*The statements in this section about the missing comparison with real fires and about the scenario definitions describe the first version and are superseded by the section above.*

The dashboard now contains an on-request spread model; method, scenario assumptions and limits are in [SPREAD_MODEL.md](SPREAD_MODEL.md). It is a scenario calculation and **has not been compared with the progression of any real fire**.

- 25 new JavaScript checks (30 in total), including the per-pixel fire picture used for playback, the lookup of burning cells that places flames and smoke, the ranking used by automatic mode, and the measures behind the operations view: behaviour at head, flank and rear from the local speed of the edge, the length of the active edge, the classed picture of the edge, and the earliest arrival along a road. The Rothermel implementation matches the BehavePlus V6 verification case for fuel model 10 within 0.3 % and stays within a plausibility band of the published 1982 table for all 13 fuel models. The grid simulation reproduces the analytical ellipse (head distance within 3 %, area within 10 %), follows an hourly wind shift, runs faster upslope, stops at closed barriers, holds through wet or snow-covered hours and applies crown fire only above the initiation threshold. Isochrone polygons, land-cover rasterization with holes and the vector-tile reader are covered.
- Browser runs with real DWD ICON weather, Terrain Tiles elevation and OpenStreetMap land cover near Treuenbrietzen and Jüterbog, in the Spreewald region and in Mecklenburg, from a hand-set point, a synthetic thermal observation and a synthetic perimeter: results appear within a few seconds; model layers survive basemap and 3D switches; a start on water, wet-weather stalling, invalid custom weather and phone width behave as described. Playback, the fire picture on 3D terrain and automatic mode (strongest non-industrial hint chosen, map not moved, manual choice kept, industrial hints ignored) were exercised with synthetic observations because the local feed had no key. A first playback built from polygons and extruded walls looked poor and was replaced; one frame of the replacement takes about 5 ms to paint. Flame and smoke particles, the twofold relief exaggeration with shading and haze, and the camera sweep were added afterwards and checked in still frames in 2D and 3D. Motion smoothness and frame rate were not measured: the test pane was throttled to a few frames per second. The operations view (edge coloured by flame-length step, readout with wind and head speed, countdowns to places, roads and railways, key moments) was checked in still frames in 2D and 3D near Jüterbog with custom weather, with a run that does not spread, and with a forecast altered in the test browser so the wind turns and freshens; Its flame-length steps and arrival times have not been compared with any real fire. The picture was then moved to the graphics card (WebGL 2, 1024 px, cubic smoothing, blended edges) and the time rings were rounded for drawing; one model-time step, including the readout, took about 1 ms of script time in the test browser, against roughly 6 ms for the processor-painted picture alone. The shader is not covered by automated tests and was checked by eye in 2D and 3D on both basemaps. A playback start could briefly produce a negative model time and stop the readout; this is fixed. No synthetic observation or perimeter was stored or published.
- A first implementation queried land cover from the public Overpass API. During testing both public instances returned HTTP 502 or timed out for more than 30 seconds, so land cover now comes from OpenFreeMap vector tiles. Those tiles do not carry leaf type; forest type is therefore an explicit user choice defaulting to conifer.
- Not verified: agreement with observed fire growth, fuel-model choice for German stands, the canopy wind reduction, the crown-fire assumptions, and how often a real fire stays inside the unfavourable isochrone. Spotting, suppression and barriers narrower than a grid cell are not modelled. Provider outages degrade visibly: no weather gives an error message, no elevation gives flat terrain with a note, no land cover gives uniform forest with a warning. Each path was exercised in the browser by blocking the provider; real outages of each provider were not observed.

## Current camera and map refinement

See [the complete camera report](validation/CAMERA_REFINEMENT.md): 72 real video files, 35 development /37 reserved; positive clips detected **11/41 →26/41**, five false smoke alerts unchanged over 21.13 decoded negative minutes. Reserved positive clips **5/21 →11/21**, three false alerts unchanged. Faint smoke remains poor (11/33 positive archive frames). This is an improvement in supervised flame review, **not operational acceptance**.

The public dashboard replaces 0.05° density squares with approximate per-observation sensor context from FIRMS scan/track or an explicitly nominal sensor scale. Industrial context is gray, including clusters; no fire icons imply wildfire confirmation. UBA PRTR /EEA 2024 facilities are checked within 1 km, with source IDs and distances retained. Context does not prove the heat source or rule out an actual fire. Raw observations remain visible by default; reviewed incident boundaries are unaffected.

Current checks: 40 Python and ten JavaScript checks, TypeScript and production build; actual positive/negative worker replays. [Cloud collection 39170278272](https://github.com/kletterrn/Ignis/actions/runs/39170278272) passed with cached industrial context. The browser verified facility naming, gray markers and the new layer controls on GitHub Pages. Final deployment/CI links are supplied with the delivery.

## Earlier 3D, stereo and thermal increment

- 25 Python checks and two JavaScript map checks pass locally. New checks run real
  OpenCV stereo matching on a deterministic synthetic 4 m plane, reject invalid
  calibration and unsynchronized pairs, verify scaled Kelvin temperatures,
  nodata coverage and projected threshold area, and enforce local-only results
  without automatic publication. CI now installs OpenCV; PyTorch-specific checks
  still require the local locked environment.
- Stereo reference result: median 4.000 m, valid-pixel fraction approximately
  43.52%, depth range 3.979–4.021 m. This is synthetic geometry, not real sensor
  accuracy. PLY/NPZ exports and a rotatable local point cloud are implemented.
- Synthetic thermal input: 20 / 80 °C, 256 hot pixels at 4 m² each, candidate
  footprint 0.1024 ha. Temperature metadata, scale/offset, masks, unit conversion
  and input/calibration provenance are retained. Thermal thresholds never create
  confirmed incidents or approved perimeters automatically.
- Public/shared map has real Terrarium DEM terrain at vertical scale 1:1,
  2D/3D switching, compass and fullscreen. MapLibre was updated from 5.6.0 to
  5.24.0 after browser testing found terrain-switching renderer failures; styles
  rebuild their DEM sources together. Terrain tiles were verified reachable with
  CORS. DEM resolution/date vary and are not survey accuracy claims.
- Code is Apache-2.0 with third-party data notices. SENSOR_GUIDE.md documents the
  sensor contract and fixtures; RESPONDER_READINESS.md records agency acceptance
  gates. No real stereo/thermal hardware calibration or field test was available.
- Browser operator checks completed both sensor upload forms using the synthetic
  fixtures, produced the expected values and download links, and retained result
  history across reload. Shared 3D imagery terrain rendered successfully after
  the renderer update. A forced terrain-provider outage was not browser-tested.
- The first cloud CI run exposed an unbounded test dependency install selecting
  OpenCV 5 despite the application requiring OpenCV <5. CI now uses the tested
  direct versions from uv.lock via requirements-ci.txt, without PyTorch weights.
  The corrected [GitHub run 39166712248](https://github.com/kletterrn/Ignis/actions/runs/39166712248) passed both core and Site jobs.

## Passed locally

- 38 Python regression tests (including preservation of local detail in large camera frames): CSV/schema validation, UTC parsing, provider timeouts without credential disclosure, coordinate and polygon validity, independent area calculation, holes, symmetric growth, missing coverage, contraction, record deduplication, durable publication retry, access/origin/CSRF protection, review/publish/withdraw, upload rejection, interrupted camera recovery and temporal confirmation.
- TypeScript type checking and production Site build.
- Local D1-backed HTTP checks: missing credentials rejected; collector/operator role separation; browser-origin rejection; invalid coordinates rejected; repeated ingestion deduplicated; approved perimeter visible only with a published incident; withdrawal hides it; private evidence unavailable. Windows Miniflare sometimes restarts after an early rejected POST; the check retries that specific adapter response. Product publication retries transient failures independently.
- Real model weights downloaded from the official PyroVision v0.2.0 release, verified against SHA256 `e536564ef97d2aed90a7572f08ca752087fc10f7c3544911edca70f473d55fc7`; all model state keys matched the current Holocron implementation.
- End-to-end isolated MP4 replay: 28 real Getty Fire camera archive frames encoded as a clearly accelerated video and processed; zero automatic candidates and one image manually selected as evidence (3.89 frames/s in that smoke-only revision); two explicitly synthetic georeferenced boundaries approved; 15.948 ha added area calculated; publication visibility and withdrawal checked. No fixture incidents were sent to the public site.
- Geometry arithmetic: 298.9868847 ha versus 298.9868881 ha from independent WGS84 geodesic calculation, a relative difference of approximately 0.00000115%. This validates the area calculation for that test geometry, not the accuracy of fire delineation.
- dNBR processing tested on georeferenced four-band synthetic before/after rasters. All-cloud coverage correctly prevents an outline. Drone raster previews retain georeferencing and exclude nodata from their observed footprint.

## Historical first camera revision (18 October; superseded by report above)

ReXNet crop-maximum scores previously promoted many non-fire scenes. That revision used a pinned Pyronear YOLO11s ONNX smoke detector with RGB letterboxing, crop-to-frame box transforms and NMS. Five overlapping detections spanning at least four seconds are required for a review item; one item per episode, rearmed after 30 seconds without a positive sample. Scores are uncalibrated. Manual evidence capture remains available. Interrupted recovery, bounded queues and monotonic RTSP time are retained; dropped samples and insufficient throughput are visible.

The frozen [protocol](validation/camera_protocol.json) and [complete results](validation/camera_results.json) include source URLs, SHA256 values, individual scores/boxes, clip durations and alert timestamps. Run `uv run python -m scripts.evaluate_camera --fetch`. Both actual pretrained models were executed on the same inputs; no simulated model outputs were used. The four 2026 HPWREN events postdate the fixed 2025 detector. Getty/Henderson were development only. Stage-one evaluation is preserved in commit b1a02b6; no threshold was adjusted after seeing these holdout scores.

| 66 archive frames: 34 positive / 32 negative | Previous ReXNet | Current smoke detector |
| --- | ---: | ---: |
| True positives / missed positives | 25 / 9 | 15 / 19 |
| False positives / true negatives | 18 / 14 | 1 / 31 |
| Precision | 58.14% | 93.75% |
| Recall | 73.53% | 44.12% |

False-positive frames fell by 94.4%, but recall deteriorated materially. Crosley and Sorrento each had **zero detected positive frames**. These sparse minute-cadence images do not establish continuous alarm rates or event latency. Labels follow the archive's visible-plume onset rather than an independently adjudicated German dataset. Credit: [HPWREN / UCSD](https://www.hpwren.ucsd.edu/FIgLib/).

Seven actual [FURG videos](https://github.com/steffensbola/furg-fire-dataset), at the pinned source revision and their original frame rate, were decoded and sampled once per video second. Five negative clips total **367.73 seconds (6.13 minutes / 0.10215 camera-hours)**. Source XML confirms no annotated fire in the negative clips. Previous pipeline: three false review alerts, 29.37/hour over this short exposure. Current pipeline: zero observed false alerts; **the one-sided 95% Poisson upper bound is still 29.33/hour**, so no low operational false-alert rate is established. The assumptions behind that interval may not describe correlated real camera scenes.

Both positive clips (`hand_held_camera_wildfire`, 25.79 s; `hand_held_batteries_night`, 20.52 s) produced **no automatic alert in that revision**, compared with one each previously. A smoke-only model and a fixed-view spatial policy do not support a general handheld or nighttime flame detector. FURG videos predate upstream training; training overlap is unknown and they are not claimed as an upstream-independent model holdout. No German/night/seasonal field precision or recall is established.

Measured mixed-input CPU inference: previous 8.44 frames/s, current 2.19 frames/s; native large camera frames with ten views achieved only approximately 0.49 frames/s in development. These are local CPU timings, exclude network/decode/operator latency, and do not establish real-time capacity on another PC. No GPU or live RTSP throughput was measured.

Mighty Mongoose v5.1.0 and Tenacious Tiger v8.3.0 were also explored on a small subset after stage-one results were known. They still missed smoke scenes and were not adopted. Those diagnostics are development comparisons, not fresh holdouts. No claims of improved responder readiness are made from them.

**Decision:** retain explicit experimental status and operator review. The camera acceptance gate is failed. The reduction in false alarms does not compensate for missed fires and does not make this an emergency warning system.

## Hosted and provider verification

- Public dashboard deployed on [GitHub Pages](https://kletterrn.github.io/Ignis/), deployment [39167980302](https://github.com/kletterrn/Ignis/actions/runs/39167980302). Relative assets and read-only API configuration are generated by `scripts.prepare_site --github-pages` and published by `pages.yml`. Previous Sites frontend redirects to this address. Dynamic D1/R2/API hosting remains on Sites; GitHub Pages cannot execute that backend.
- Exact-origin CORS permits public GET requests from `https://kletterrn.github.io`; an unrelated origin receives no allow-origin header. Unauthenticated cloud ingestion returns 401; operator routes remain unavailable publicly. Source archives contain no local credentials or raw footage.
- Updated NASA credentials stored locally and in the existing GitHub Actions secret. [Collector run 39168233135](https://github.com/kletterrn/Ignis/actions/runs/39168233135) succeeded: all four FIRMS sources and five weather points connected. Browser showed 93 filtered 24-hour thermal observations, live weather and 4/4 healthy feeds at the verification time. These are unconfirmed thermal observations, including possible non-wildfire heat sources.
- Corrected Copernicus OAuth returned 200. Public STAC search found real Sentinel-2 scenes; authenticated Process returned a 36 × 56 pixel, four-band, georeferenced raster over [13.95,50.85,13.96,50.86], with 100% observed coverage and SCL classes 3/4/5. Product `S2A_MSIL2A_20261016T101041_N0513_R022_T33UVS_20261016T170806`; STAC product start 10:10:41.024 UTC, Process catalog tile time 10:16:48.138 UTC. The former one-second time filter returned an empty TIFF with HTTP 200. Selection now spans ±15 minutes around product start, preserves scene/time-basis provenance, and rejects missing coverage before replacing evidence. Authentication failures are actionable and redacted. Cloud/shadow masking still applies during change mapping.
- The cloud collection path ran on GitHub independently of local processing. The PC was not physically shut down during the check. Scheduled timing remains best effort.
- **Observed collection cadence (checked 1 December 2026):** the workflow asks for a run every 15 minutes. `gh run list --workflow collect.yml --limit 30` shows 30 scheduled runs between 21 November 07:29 UTC and 30 November 22:57 UTC, where about 925 were requested. Gaps ranged from 4.1 to 13.2 hours, median 8.3 hours. All 30 succeeded and each took about one minute, so the delay is GitHub's scheduling, not a failing job. Public satellite data were therefore usually several hours old. On 1 December the dashboard showed "Satellitendaten nicht verfügbar" and dashes about 12 hours after the last successful collection, although detections were listed.
- **Stale-feed display:** a source whose last retrieval succeeded more than 45 minutes ago is `stale`; a source whose last attempt failed stays `unavailable`. The dashboard keeps counts and list for stale data and states the age. Checked in the browser against a local store with an 11-hour-old collection ("Satellitendaten veraltet", "Letzter Abruf vor 11 Std. … Daten können veraltet sein", 9 listed and 9 counted) and with a failed last attempt ("Satellitendaten nicht verfügbar"). The new status logic was also run on the live cloud API response of 1 December (API status `unavailable`, source `stale`, 5 observations) and read it as stale, 12 hours old. Not checked on GitHub Pages itself: that needs the Pages deployment, and the cloud API keeps its old status logic until its owner redeploys it.
- **Collector repetition:** a scheduled run now collects up to three times, 15 minutes apart, bounded to four rounds in code. This is covered by a unit check only. It has not run on GitHub, and whether it changes how often GitHub starts the schedule is unknown. It cannot restore a 15-minute cadence while GitHub starts the workflow every eight hours.

## Still unverified

- The old public NASA/CARTO values were removed from the local configuration and the tracked `.env` was deleted. Provider-side revocation was not performed; historical Git commits still contain the former file.
- No physical camera, RTSP endpoint, thermal sensor or drone was available. Real hardware reconnection, device timestamps, calibration, field georeferencing and thermal interpretation remain unverified.
- Real Sentinel segmentation has not been compared against dated Copernicus ground references. The comparison tool reports overlap, area error and Hausdorff distance when matching candidate/reference polygons are supplied. No real-world perimeter accuracy figure is claimed.
- No real-world direction/velocity accuracy, uptime guarantee or emergency-response acceptance is claimed. The spread model is an unvalidated scenario calculation, not a prediction of the real fire. Weather is modeled context; measured area change is derived only from compatible approved observations.
- Browser resizing, touch interaction and prolonged multi-day soak behavior have not been comprehensively validated.
- Current Shapely/PyTorch versions emit upstream deprecation warnings; execution and checks pass. The warnings are not hidden.

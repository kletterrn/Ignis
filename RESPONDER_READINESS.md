# Agency and responder deployment

Ignis currently supports supervised analysis and technical evaluation. It has not
passed operational acceptance as a warning or dispatch system. Public access and
an open-source license do not establish field reliability.

## What the implemented platform does

- Public German dashboard and API, 2D / 3D terrain, weather and source freshness.
- Four NASA FIRMS adapters, local video / image / RTSP inference and human review.
- Georeferenced drone raster / GeoJSON imports, Sentinel-2 search and authenticated
  download adapter, masked dNBR candidates, editable approved perimeter history.
- EPSG:3035 area, compatible dated boundary comparisons and growth sectors.
- Local calibrated stereo-pair depth/point clouds and radiometric GeoTIFF apparent
  temperature/threshold-footprint measurements; see SENSOR_GUIDE.md.
- Local-only raw footage and credentials; explicit selected-evidence publication,
  withdrawal and retriable outbox; independent collector / operator write tokens.
- On-request spread model: base and unfavourable scenarios from forecast
  weather, terrain and mapped land cover, with roads, railways and watercourses
  as barriers, spotting in the unfavourable scenario, user-drawn containment
  lines, official DWD warnings and a printable situation report; compared with
  ten past fires and 81 dated satellite detections; see SPREAD_MODEL.md.
- System status of every data source with age, an offline banner, satellite
  overpass times with modelled cloud cover, and a stated trust state for every
  thermal hint (never a confirmation).
- Reproducible tests and replay fixtures. See VALIDATION.md for actual results.

The 3D map drapes the same reviewed boundaries and weather on a bare-earth DEM.
The vertical scale is 1:1. Hectares remain projected footprint areas. It does not
measure flame height or volume, reconstruct drone meshes or perform physical camera
calibration. Modelled spread isochrones are a separate, clearly labelled
scenario calculation and never an observed fire front. The separate stereo adapter accepts supplied
calibration and synchronized pairs; its coordinates remain local to the camera.
Terrain, satellite basemap and incident imagery can
have different dates and resolutions. DEM relief is not survey-grade evidence.

## Current release acceptance

| Gate | Evidence now | Required before operational reliance |
| --- | --- | --- |
| Live detection feeds | All four NASA feeds + weather collected on GitHub; corrected Copernicus OAuth and real raster download verified. Overpass times of the five satellites predicted from public orbital elements (552 of 552 real detections in a predicted pass, at most 2.6 min off); age of every collected source shown in the system status | Outage/recovery exercise; a collection cadence that holds for days (pull request 4); a geostationary source for faster revisit (needs an owner account) |
| Camera reliability | 72 real videos: 26/41 positive clips detected (previous 11/41); 5 false alerts unchanged in 21.13 negative minutes. Reserved set: 11/21 versus 5/21 positives, 3 false alerts unchanged. Faint smoke still weak. Acceptance FAILED; see validation/CAMERA_REFINEMENT.md | Independent German day/night/season/negative footage, calibrated operating threshold, recall/precision and continuous false alerts per camera-hour agreed with the agency |
| Physical hardware | Recorded replay and restart tests work | Real RTSP loss/reconnect, timestamp drift, device calibration, power/network interruption, sustained throughput and evidence provenance |
| Perimeter quality | Geometry arithmetic and synthetic dNBR checks pass | Dated real Sentinel/drone comparisons against independent reference products; report IoU and delineation error separately from area arithmetic |
| Movement interpretation | Compatible boundary differencing, missing-coverage and symmetric-growth guards | Field verification of observed growth and sampling limits; preserve uncertainty and avoid inferring the fire front from wind |
| Spread model | Equations match the BehavePlus reference case; grid simulation matches the analytical ellipse; barriers, spotting and drawn lines tested; WebGL picture checked automatically against the processor picture. Hindcast of ten fires: base scenario typically a factor of 1.8 off on three tuning fires and 3.7 on seven test fires (2 of 10 test reports within a factor of 2); unfavourable scenario above all 15 reported areas but had reached only 72 % of early satellite detections. Not a validation; the criteria for the label are in SPREAD_MODEL.md | Fires with a mapped progression of the front, at least 20 independent test fires across fuel types, fuel and barrier assumptions agreed with forestry and fire-service experts, an outer bound that contains at least 90 % of detections, and a procedure defining who may use the output for which decision |
| Security / access | Loopback operator, CSRF/origin guards, write-role isolation and private evidence checks | Agency security review, token rotation/recovery exercise, audited operator access, approved camera placement and evidence retention policy |
| Service resilience | GitHub collection and durable local publication retry demonstrated; system status and offline banner in the dashboard; a full model run takes under 2.5 s with a sixfold CPU slowdown in headless Chrome | Agreed availability/latency target, external monitoring and alert escalation, restore-tested backups, multi-day soak/load tests, tests on real phones and with screen readers, and a responsible on-call operator |
| Incident use | Human review and public withdrawal supported | Named agency sponsor, documented operating procedure, operator training and signed acceptance criteria |

The current architecture assumes one local operator. Shared agency operator
accounts, dispatch integrations, guaranteed scheduling, and an operational alert
escalation service are not implemented. The free-hosted pilot is best effort.

## What only the owner, a fire service or an authority can do

No further code in this repository removes these items.

**The owner of the repository and the cloud service**

1. Review and merge the open pull requests; GitHub Pages redeploys the
   dashboard from `main` on its own (`.github/workflows/pages.yml`).
2. For the collection cadence (pull request 4): create the GitHub environment
   `collector-takt` with a wait timer of 14 minutes (Settings → Environments),
   merge, start the chain once with `gh workflow run collect.yml --repo
   kletterrn/Ignis`, and watch `gh run list --repo kletterrn/Ignis --workflow
   collect.yml --limit 30` over several days. The Open-Meteo timeouts from the
   GitHub runner (4 of 12 runs on the test branch) are still open there.
3. Redeploy the Sites data service under `site/` when its code changes (see
   README, operator checklist); the dashboard does not need it for this work.
4. A faster-revisit (geostationary) source, if wanted: either check in your
   own terminal whether the existing FIRMS key serves a geostationary source
   (`https://firms.modaps.eosdis.nasa.gov/api/data_availability/csv/<KEY>/all`;
   the key belongs only in your terminal and in GitHub secrets, never in a
   file, commit, chat or shared URL), or register free of charge with EUMETSAT
   for the LSA SAF FRP-PIXEL product and store its credentials as GitHub
   secrets. Either way a collector adapter has to be written afterwards.
5. The EEA industry register: nothing to do while EEA is down; after it
   returns, check in the system status that the industry register's last
   success moves to the current day.

**A fire service, a forestry administration or a state authority**

1. Decide whether, by whom and for which decisions the platform may be used
   in operations; name a sponsor, write the operating procedure, train
   operators and sign acceptance criteria.
2. Provide data the model can be tested against: mapped fire perimeters over
   time (airborne infrared, drone), times from incident logs, documented
   ignition points.
3. Review the fuel assignments for German stands, the assumed widths of roads,
   tracks and ditches as fire barriers, and the attack classes of the
   operations view.
4. Agree availability and latency targets, monitoring, escalation and an
   on-call operator; carry out a security review.

## Supervised evaluation procedure

1. Clone the public repository, retain licenses, run the locked installation and
   regression checks. Keep credentials and raw evidence outside version control.
2. Use a separate test deployment and test tokens. Run the isolated replay;
   verify review, mapped perimeter, dated comparison, publication and withdrawal.
3. Configure live providers and a permitted camera with a documented field of
   view. Establish independent reference labels before selecting a threshold.
4. Measure continuous false alerts, missed events, latency and outages. Validate
   mappings against independently dated/georeferenced evidence.
5. Exercise offline/restart/publication failures and restore backups. Publish
   only reviewed findings and preserve their acquisition times and limitations.
6. Record agency-specific acceptance results and unresolved risks. Until accepted,
   maintain established emergency observation/reporting procedures independently.

No software check in this repository substitutes for those field acceptance steps.

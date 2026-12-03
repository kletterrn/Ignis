# Third-party software and data

The root Apache-2.0 license covers Ignis code, including the local processor and
web application. It does not relicense dependencies, pretrained weights, tiles,
imagery, or third-party observations. Retain their notices when redistributing.
Dependency versions are recorded in `uv.lock` and `site/package-lock.json`;
installed packages contain their own license notices.

| Component / source | License or terms / attribution |
| --- | --- |
| MapLibre GL JS | BSD-3-Clause; https://github.com/maplibre/maplibre-gl-js |
| Pyronear YOLO11s checkpoint | Downloaded separately, pinned revision/SHA256 in `services/camera.py`. The Hugging Face card labels Apache-2.0 but the actual ONNX metadata states AGPL-3.0; retain both notices and resolve licensing with the upstream publisher before redistributing weights or offering a derivative model service. https://huggingface.co/pyronear/yolov11s and https://ultralytics.com/license |
| CCTV-AI flame model | Pinned Hugging Face revision and SHA256 in `services/camera.py`. Publisher card says MIT for weights; embedded ONNX metadata says AGPL-3.0. Preserve both notices; weights are downloaded separately, never committed. https://huggingface.co/fiacecson20/cctv-ai-fire-smoke |
| FIRESENSE video database | Nikos Grammalidis, Kosmas Dimitropoulos, Enis Cetin (2017), CC BY 4.0; DOI 10.5281/zenodo.836749. Archives/video remain local; public reports contain attribution, URLs and hashes. https://zenodo.org/records/836749 |
| EEA Industrial Emissions Portal site coordinates (2024, surrounding countries) | EEA attribution and CC BY reuse notice retained; paginated public IED SiteMap service, limited to the displayed Germany-region bbox and non-German sites. https://industry.eea.europa.eu/industrial-emissions/explore-data-on-the-map and https://www.eea.europa.eu/en/legal-notice |
| UBA / thru.de PRTR 2024 facility coordinates | CC0 1.0 per official PRTR API specification; UBA / thru.de attribution retained. Register vintage is 2024; proximity does not prove the thermal source or exclude an actual fire. https://app.thru.de/api/v1/doc/ and https://thru.de/downloads/ |
| ONNX Runtime | MIT; https://github.com/microsoft/onnxruntime |
| FURG Fire Dataset | CC0; Steffens et al., https://github.com/steffensbola/furg-fire-dataset. Videos/XML downloaded locally for validation only. |
| PyroVision and Holocron | Apache-2.0; official weight URL and SHA256 in `services/camera.py`; https://github.com/pyronear/pyro-vision |
| OpenStreetMap | © OpenStreetMap contributors, ODbL data; tile service has separate usage policy: https://www.openstreetmap.org/copyright and https://operations.osmfoundation.org/policies/tiles/ |
| Esri World Imagery | Esri and contributing imagery providers; visible source attribution is retained. Service terms apply: https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9 |
| Terrain Tiles on AWS | Mapzen / Tilezen aggregated DEM; attribution varies by source. Europe terrain data produced using Copernicus data and information funded by the European Union — EU-DEM layers; Austria © offene Daten Österreichs — Digitales Geländemodell (DGM) Österreich; global SRTM / GMTED2010 courtesy of USGS; global ETOPO1 courtesy of NOAA. Complete credits: https://github.com/tilezen/joerd/blob/master/docs/attribution.md; dataset: https://registry.opendata.aws/terrain-tiles/ |
| OpenFreeMap vector tiles (OpenMapTiles schema) | Land cover, water, built-up areas and place names for the spread model, fetched by the browser on request. © OpenMapTiles, data © OpenStreetMap contributors (ODbL); https://openfreemap.org/ and https://openmaptiles.org/ |
| Fire-behaviour equations | Reimplemented from the public USDA Forest Service publications listed in SPREAD_MODEL.md. The MIT-licensed `fire-behavior-simulator` by Collin D. Bevins was read as a reference for comparison; none of its code is included. https://github.com/cbevins/fire-behavior-simulator |
| DWD ICON / Open-Meteo weather | Modeled weather, CC BY 4.0 attribution; public free API used for the noncommercial pilot. https://open-meteo.com/en/docs/dwd-api and https://open-meteo.com/en/terms |
| EFFIS burnt-area perimeters (hindcast only) | Outlines of ten past fires in `validation/hindcast/inputs/`, taken from the yearly layers `modis.ba.poly.<year>` of the European Forest Fire Information System. © European Union, 1995-2026; reuse authorised with acknowledgement of the source (Commission Decision 2011/833/EU, CC BY 4.0 where not stated otherwise). https://forest-fire.emergency.copernicus.eu/ |
| Open-Meteo historical weather (hindcast only) | Hourly reanalysis weather for ten past fires in `validation/hindcast/inputs/`, CC BY 4.0; derived from ECMWF / Copernicus Climate Change Service reanalysis data (ERA5 family), generated using Copernicus Climate Change Service information. https://open-meteo.com/en/docs/historical-weather-api |
| NASA FIRMS | NASA FIRMS and the named MODIS / VIIRS source retained per observation; https://www.earthdata.nasa.gov/data/tools/firms. The hindcast keeps subsets of the public yearly country files (`validation/hindcast/inputs/detections-*.json`) and the tests a small sample of the public Europe 24-hour files (`tests/fixtures/passes.json`), with FIRMS named as source. |
| CORINE Land Cover 5 ha (2018), BKG | Forest type for the spread model, read in the browser from the WMS of the Bundesamt für Kartographie und Geodäsie. Datenlizenz Deutschland – Namensnennung – Version 2.0; © Bundesamt für Kartographie und Geodäsie (2018), data base CORINE Land Cover, Copernicus Land Monitoring Service. https://sgx.geodatenzentrum.de/wms_clc5_2018 and https://www.govdata.de/dl-de/by-2-0 |
| DWD warnings (GeoServer) | Official weather warnings for the start point of a model run, requested by the browser from https://maps.dwd.de/geoserver (layer Warnungen_Gemeinden). Source: Deutscher Wetterdienst; geometry © GeoBasis-DE / BKG. Terms of use: https://www.dwd.de/EN/service/copyright/copyright_artikel.html |
| DWD station observations (hindcast sensitivity only) | 10-minute wind and extreme wind of station Doberlug-Kirchhain (01001), made hourly in `validation/hindcast/inputs/station-falkenberg-2022.json`. Data base: Deutscher Wetterdienst, CC BY 4.0; https://opendata.dwd.de/climate_environment/CDC/ |
| CelesTrak orbital elements | General perturbations element sets (OMM JSON) for five satellites, requested by the browser and cached for 12 hours; a sample is kept in `tests/fixtures/passes.json`. Provided by CelesTrak (T. S. Kelso); usage guidance: https://celestrak.org/NORAD/documentation/gp-data-formats.php |
| BehavePlus spotting equations | Albini (1983) and Chase (1984) surface-fire spotting distance and Albini (1979) torching-tree spotting distance with its species coefficients, transcribed from `spot.cpp` of the `behave` library of the USDA Forest Service Missoula Fire Sciences Laboratory, which is a work of the US federal government in the public domain (17 U.S.C. 105). https://github.com/firelab/behave |
| NASA GIBS, MODIS Terra vegetation index | 16-day and monthly NDVI composites (MOD13A1, MOD13A3) and the colour map `MODIS_L3_NDVI`, read in the browser and by the hindcast for the vegetation state of the spread model. NASA data, no restriction on use; please acknowledge NASA EOSDIS GIBS and the MODIS Land team. https://gibs.earthdata.nasa.gov/ |
| NWCG Fireline Handbook production tables | Fireline production rates for engine crews and 20-person crews (PMS 410-1, 2004, Appendix A), used as numbers in the fire-fighting reading. US government work. |
| Copernicus Sentinel | Copernicus Sentinel data terms, acquisition dates and product identifiers retained; https://dataspace.copernicus.eu/ |
| HPWREN FIgLib validation imagery | © HPWREN / UCSD, https://www.hpwren.ucsd.edu/FIgLib/. Downloaded locally only; not included in GitHub or the public Site. |

Terrain tiles are visualization context. Their resolution and acquisition dates
vary; a 1:1 vertical display is not a claim of surveyed height accuracy. Tile
services and the noncommercial weather endpoint provide no Ignis uptime guarantee.
Agency or commercial deployments must verify their intended provider usage and
provision suitable services; the software does not activate paid accounts.

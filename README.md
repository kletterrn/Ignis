# Ignis · Feuerbeobachtung

[Öffentliche Plattform auf GitHub Pages](https://kletterrn.github.io/Ignis/) · [Cloud-Collector](https://github.com/kletterrn/Ignis/actions/workflows/collect.yml)

Deutschlandweiter, nichtkommerzieller Feldpilot: Satelliten-Wärmehinweise, modelliertes Wetter, lokale Kameraauswertung und geprüfte Brandflächen mit zeitlichem Vergleich. Der vollständige Python- und Webapp-Quellcode ist unter [Apache-2.0](LICENSE) offen verfügbar; siehe [Mitwirken](CONTRIBUTING.md) und [Drittanbieterhinweise](THIRD_PARTY_NOTICES.md).

## 3D-Ansicht und behördliche Erprobung

Unter **Darstellung → 3D-Gelände** wird ein echtes Höhenmodell mit Höhenmaßstab 1:1 geladen. Näher heranzoomen; mit rechter Maustaste oder Umschalt + Pfeiltasten drehen/neigen. Kartenstil, geprüfte Brandflächen, Zeitverlauf und Wind bleiben nutzbar; Vollbild ist über die Kartensteuerung verfügbar. Ein Ausfall der Höhendaten führt zur beschrifteten 2D-Ansicht zurück. Die DEM-Kacheln kommen aus dem offenen [Terrain-Tiles-Datensatz](https://registry.opendata.aws/terrain-tiles/); Auflösung und Datenalter variieren.

3D zeigt das Gelände mit kartierten Flächen, keine gemessene Flammenhöhe oder Brandvolumen. Hektarangaben bleiben unabhängig davon in EPSG:3035 berechnet. Für Behörden und Einsatzkräfte beschreibt [RESPONDER_READINESS.md](RESPONDER_READINESS.md) die vorhandenen Abläufe und die offenen Abnahmen. Die Plattform ist zur begleiteten Erprobung verfügbar; Einsatzreife ist noch nicht nachgewiesen.

Die lokale Konsole enthält zusätzlich **Stereo-Tiefe mit drehbarer 3D-Punktwolke** und **radiometrische Thermalauswertung**. Benötigt werden echte Kalibrierparameter/synchrone Bildpaare bzw. orthorektifizierte Temperatur-GeoTIFFs mit Sensor-Metadaten. [SENSOR_GUIDE.md](SENSOR_GUIDE.md) dokumentiert Formate, Grenzen, Exporte und reproduzierbare synthetische Testdaten. Normales Video liefert keine Temperaturen; Stereo-Kamerakoordinaten liefern ohne georeferenzierten Kamerapose-Nachweis keinen Brandort.

## Ausbreitungsmodell

Der Abschnitt **Ausbreitungsmodell** rechnet auf Anforderung im Browser, wie weit sich ein Feuer ohne Brandbekämpfung in 3, 6 oder 12 Stunden ausbreiten könnte. Start ist ein gesetzter Zündpunkt, ein Wärmehinweis (Sensorumfeld als ungeprüfte Startannahme) oder eine freigegebene Brandfläche. Grundlage sind das Rothermel-Bodenfeuermodell mit 13 Standard-Brennstoffmodellen, stündliches DWD-ICON-Wetter über Open-Meteo, Hangneigung aus dem Terrain-Tiles-Höhenmodell, Landbedeckung aus OpenStreetMap-Vektorkacheln (OpenFreeMap, mit Kartenstand angezeigt) und die Waldart (Laub-, Nadel- oder Mischwald) aus CORINE Land Cover 5 ha 2018 des BKG, wo diese Karte antwortet. Straßen, Wege, Bahnlinien und Gewässer halten das Modellfeuer, wo sie breiter sind als die Flammenlänge des anlaufenden Saums (Breiten angenommen); im ungünstigen Szenario trägt Flugfeuer (Albini 1983) das Feuer über Lücken. Eigene **Sperrlinien** (5 bis 50 m) lassen sich auf der Karte zeichnen; das Basisszenario wird dann auch ohne sie gerechnet und der Unterschied genannt. Amtliche DWD-Warnungen für den Startpunkt erscheinen neben der Rechnung, gewarnte Böen gehen ins ungünstige Szenario ein. Der **Lagebericht** speichert die Rechnung mit Kartenbild und allen Kennzeichnungen als druckbare HTML-Datei. Die Karte zeigt Isochronen für ein **Basisszenario** (Prognosewind; Nadelwald als lichter Wald mit Gras- und Krautschicht) und ein **ungünstiges Szenario** (böiger, Windrichtung ±20°, trockenerer Brennstoff, Hinweis auf mögliches Kronenfeuer); dazu Flammenlänge, Einordnung der Bekämpfbarkeit, erreichte Orte mit frühester Modellzeit und GeoJSON-Export. Für Übungen kann ein eigenes Wetterszenario gesetzt werden. Ein Zeitregler spielt den Modellablauf ab. Die Darstellung **Einsatzlage** (Standard) färbt den aktiven Feuersaum nach der Flammenlänge, die das Modell an Kopf, Flanken und Rücken rechnet (vier Stufen nach US-Richtwerten zur Bekämpfbarkeit, in Deutschland nicht validiert), zeigt Wind und Kopfgeschwindigkeit der jeweiligen Stunde, die Länge des aktiven Saums je Stufe, die Zeit bis zur frühesten Ankunft an Orten, Hauptstraßen und Bahnlinien und eine Liste der Schlüsselmomente (Winddrehung, Überschreiten einer Stufe, Ankünfte) zum Anspringen. Wahlweise gibt es ein anschauliches Feuerbild (leuchtender Saum, dunkle abgebrannte Fläche), auch mit flackernden Flammen und Rauch, der mit dem Modellwind zieht, in 3D auf zweifach überhöhtem, schattiertem Gelände; Flammen, Rauch und Überhöhung sind dort Darstellung, keine Messung. Mit „Automatisch für Wärmehinweise“ wird ein angeklickter Hinweis sofort gerechnet und nach jeder Aktualisierung der auffälligste Hinweis außerhalb von Industriekontext.

Das ist eine Modellrechnung mit offengelegten Annahmen, keine Vorhersage der tatsächlichen Brandentwicklung: ohne Brandbekämpfung außer eingezeichneten Sperrlinien, ohne Flugfeuer im Basisszenario, ohne Kenntnis des realen Bewuchszustands. Die Gleichungen sind rechnerisch gegen den BehavePlus-Referenzfall geprüft. Zehn Brände wurden mit dem Wetter des jeweiligen Tages nachgerechnet, drei deutsche Kiefernwaldbrände zum Einstellen und sieben zur Prüfung (Lübtheen 2023, Falkenberg/Elster 2022, Deurnsche Peel und Meinweg 2020, Wareham 2020, Hohes Venn 2026, Böhmische Schweiz 2022): Das Basisszenario liegt bei den Einstellbränden im Mittel um den Faktor 1,8 neben den gemeldeten Flächen, bei den Prüfbränden um den Faktor 3,7; nur 2 von 10 Prüfmeldungen liegen innerhalb des Faktors 2. Gegen 81 datierte Satellitenerkennungen hatte das ungünstige Szenario in den ersten drei Stunden erst 72 % der Stellen erreicht, an denen es brannte: Es ist früh im Brand keine sichere Obergrenze. Das ist **keine Validierung**; die Bedingungen, unter denen sich das ändern könnte, stehen in [SPREAD_MODEL.md](SPREAD_MODEL.md), die Nachrechnung in [validation/hindcast](validation/hindcast/README.md) (`node validation/hindcast/run.cjs`).

## Wärmehinweise: Überflüge, Bewölkung, Belastbarkeit

Unter der Karte steht für die Kartenmitte, wann NOAA-21, NOAA-20, Suomi-NPP, Aqua und Terra den Ort zuletzt erfasst haben und wann sie ihn wieder erfassen, mit der modellierten Bewölkung (DWD ICON über Open-Meteo) zu diesen Zeiten. Die Bahnen kommen ohne Schlüssel von CelesTrak; am 2.12.2026 lagen alle 552 echten FIRMS-Erkennungen über Europa in einem vorhergesagten Überflug, höchstens 2,6 Minuten neben der Aufnahmezeit. Jeder Hinweis zeigt zusätzlich, wie oft innerhalb von 1 km Wärme erkannt wurde, ob ein späterer Überflug bei geringer Modell-Bewölkung nichts mehr sah, und eine Einstufung: Einzelhinweis, wiederholt erkannt, mehrere Satelliten, später nicht wieder erkannt, Industriekontext. Jede Einstufung trägt den Zusatz „nicht bestätigt“; Bestätigung gibt es nur durch Erkundung vor Ort oder die Leitstelle. Geostationäre Satelliten mit Viertelstundentakt sind nicht eingebunden: Ihre Daten brauchen ein Konto beim Anbieter (siehe [RESPONDER_READINESS.md](RESPONDER_READINESS.md)).

## Systemstatus

Unter der Verbindungszeile zeigt der **Systemstatus** jede Quelle, von der die Seite abhängt: Satellitenfeeds, Wetterpunkte und Industrieabgleich aus dem Datendienst mit ihrem letzten Erfolg, dazu Wetterprognose, DWD-Warnungen, Höhenmodell, Landbedeckung, Waldart und Satellitenbahnen, sobald der Browser sie nutzt. Ohne Internetverbindung erscheint ein Hinweis mit dem Notruf 112; nach der Rückkehr wird neu geladen. Seit etwa dem 30.11.2026 antwortet die Europäische Umweltagentur (EEA) mit einer Störungsseite (am 3.12.2026 HTTP 503); der Industrieabgleich für die Nachbarländer läuft deshalb mit dem zuletzt geladenen Registerstand, dessen Alter der Systemstatus nennt.

## Start unter Windows

Voraussetzung: [uv](https://docs.astral.sh/uv/), Python 3.11–3.13 (uv kann Python bereitstellen).

```powershell
Copy-Item .env.example .env # nur bei einer neuen Installation; bestehende .env nicht überschreiben
.\Launch-Ignis.ps1
```

Den eigenen NASA-FIRMS-Schlüssel in `.env` bei `FIRMS_MAP_KEY=` eintragen; die Datei ist von Git ausgenommen und darf nie eingecheckt werden. Der lokale Server sammelt dann beim Start und alle 15 Minuten selbst (`IGNIS_COLLECT_MINUTES`, `0` schaltet das ab); ohne Schlüssel wird nur Wetter gesammelt.

Operator: `http://127.0.0.1:8000/operator`. Öffentliche lokale Ansicht: `http://127.0.0.1:8000/`. Der Operatorserver bindet ausschließlich an Loopback. SQLite, Rohmaterial, Kameraadressen und Modelle liegen im ignorierten Ordner `data/`.

```powershell
uv sync --frozen
uv run pytest -q
node --test tests/*.test.cjs
uv run python -m scripts.collect
```

## Arbeitsablauf

1. Video/Bildfolge hochladen oder eine eigene RTSP-Kamera eintragen. Ein Stream, maximal ein ausgewertetes Bild pro Videosekunde; CPU ist unterstützt. Das aktuelle Bild kann auch ohne automatischen Alarm manuell als Beleg markiert werden.
2. Belege auswählen, Ereignis erstellen. Kameraort oder Rauchbild erzeugen keine Brandkoordinate oder Hektarangabe.
3. GeoJSON-Umriss importieren, auf einer georeferenzierten Drohnenaufnahme zeichnen oder Sentinel-2-Szenen suchen/laden und einen dNBR-Vorschlag erzeugen. Geometrie, Löcher, tatsächliche Abdeckung, Quellennachweis und Aufnahmezeit prüfen.
4. Fläche als neue Version speichern und ausdrücklich freigeben. Zwei kompatible freigegebene Versionen vergleichen.
5. Ereignis veröffentlichen. Nur die ausgewählten JPEG-Vorschaubilder (maximal fünf) und geprüften Flächen werden hochgeladen. „Zurückziehen“ blendet Ereignis, Flächen und Bilder öffentlich aus. Bei Netzwerkfehlern bleibt die Veröffentlichung in der lokalen Outbox und kann erneut gesendet werden.

Satellitenpunkte werden mit dem UBA-PRTR-Register und dem EEA-Industrieanlagenregister für Nachbarländer im Kartenausschnitt (Berichtsjahr 2024) abgeglichen. Hinweise innerhalb von 1 km eines registrierten Betriebs erscheinen grau mit Namen, Abstand und Quelle. Das ist Standortkontext, keine bestätigte Ursache: Auch Industrieanlagen können brennen. Rohbeobachtungen bleiben erhalten und sind standardmäßig sichtbar; „Industriekontext“ blendet sie bei Bedarf aus. Fehlende Registereinträge bedeuten nicht, dass keine Industrie vorhanden ist. Der vollständige Registerabzug wird höchstens wöchentlich geladen und in GitHub Actions ohne Zugangsdaten gecacht.

Die früheren 0,05°-Quadrate sind entfernt. **Sensorumfelder** folgen jetzt einzelnen Beobachtungen: vorhandene FIRMS-Scan-/Track-Maße bestimmen den umschreibenden Kreis, andernfalls wird ein beschrifteter nominaler Sensormaßstab verwendet. Das ist eine ungefähre Pixelumgebung bei unbekannter Scan-Ausrichtung, keine Brandgrenze und keine Hektarmessung. Industriekontext erhält keinen solchen Flächenumriss. Tatsächliche Brandflächen entstehen weiterhin nur aus geprüfter georeferenzierter Kartierung.

Flächen werden in EPSG:3035 berechnet. Verbrannte Fläche, Umrissfläche einschließlich unversehrter Inseln und aktive Fläche werden unterschiedlich bezeichnet. Wachstum ist eine Änderung kartierter Flächen; Windpfeile zeigen Luftbewegung. Fehlende/abweichende Abdeckung, unpassende Daten oder deutliche Flächenkontraktion unterdrücken die Bewegungsbestimmung.

## Zugangsdaten und Veröffentlichung

**Besucher der öffentlichen Seite brauchen keinen Schlüssel und keine Anmeldung.** Die Wärmehinweise holt der Cloud-Collector mit dem einen Projektschlüssel aus dem GitHub-Secret `FIRMS_MAP_KEY`; die Seite liest nur die gesammelten Daten. Wetter, Gelände und Landbedeckung für das Ausbreitungsmodell kommen aus offenen Diensten ohne Schlüssel. Die folgenden Angaben betreffen Betreiber und lokale Installationen. Vor einer Veröffentlichung zeigt `uv run python -m scripts.preview_pages` die Pages-Fassung lokal mit den öffentlichen Live-Daten (`http://127.0.0.1:8010`).

### Betreiber-Checkliste für die öffentliche Seite

Stand 1.12.2026: alle Einträge sind vorhanden, die Collector-Läufe waren erfolgreich. Die Liste dient der Kontrolle und dem Schlüsselwechsel.

1. **NASA-Schlüssel (nur der Betreiber):** kostenlosen MAP_KEY unter <https://firms.modaps.eosdis.nasa.gov/api/map_key/> anfordern (eine E-Mail-Adresse genügt). Dann im Terminal `gh secret set FIRMS_MAP_KEY --repo kletterrn/Ignis` ausführen und den Schlüssel in die Eingabeaufforderung einfügen. Den Schlüssel nie in eine Datei des Repositorys, einen Commit, ein Issue, eine URL oder einen Chat schreiben.
2. **Übergabe an den Datendienst:** Secret `IGNIS_COLLECTOR_TOKEN` (derselbe Wert wie im Sites-Dienst) und Variable `IGNIS_SITE_URL` müssen gesetzt sein: `gh secret list --repo kletterrn/Ignis` und `gh variable list --repo kletterrn/Ignis` zeigen die Namen, nie die Werte.
3. **Probe:** `gh workflow run collect.yml --repo kletterrn/Ignis`, nach etwa zwei Minuten `gh run list --repo kletterrn/Ignis --workflow collect.yml --limit 3`. Danach zeigt die Seite nach „Aktualisieren“ den neuen Abruf als aktuell.
4. **Datendienst unter `site/`:** Für Besucher ist keine Neuveröffentlichung nötig; die Seite leitet den Feedstatus selbst aus den Quelleneinträgen ab. Die Änderungen in `site/lib/api.ts` und `site/lib/validation.ts` (Status „veraltet“ schon in der Antwort, Felder `last_success_at`, `generated_at`, `stale_after_minutes`, mit denen das Alter nach der Serveruhr statt nach der Geräteuhr gerechnet wird) wirken erst nach einer Veröffentlichung des Sites-Projekts aus `site/.openai/hosting.json` durch den Kontoinhaber: vorher `uv run python -m scripts.prepare_site`, in `site/` dann `npm ci` und `npm run build`.
5. **Takt:** GitHub startet den Collector nur alle paar Stunden; siehe [Erfassungstakt](#erfassungstakt) für die Möglichkeiten.

- `FIRMS_MAP_KEY`: frisch ausgestellter [NASA-FIRMS-Schlüssel](https://firms.modaps.eosdis.nasa.gov/api/map_key/). Der früher öffentliche Schlüssel wurde lokal entfernt. Seine Sperrung muss beim Anbieter erfolgen; Git-Historie wurde nicht umgeschrieben.
- `CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET`: Copernicus Sentinel-Hub OAuth-Client. Ohne diese Werte funktionieren Szenensuche und lokale Rasterimporte; Szenendownload bleibt unkonfiguriert.
- `IGNIS_SITE_URL`, `IGNIS_OPERATOR_TOKEN`: lokale Veröffentlichung. Niemals in Git einchecken.
- GitHub Actions: Repository-Variable `IGNIS_SITE_URL` und Secret `IGNIS_COLLECTOR_TOKEN`; optional Secret `FIRMS_MAP_KEY`. Der Collector ist auf dem Default-Branch alle 15 Minuten eingeplant und manuell startbar; GitHub startet ihn tatsächlich nur alle paar Stunden (siehe [Erfassungstakt](#erfassungstakt)). Ohne FIRMS-Schlüssel bleibt NASA ausdrücklich unkonfiguriert; Wetter wird weiterhin gesammelt.
- Sites: separate geheime `IGNIS_COLLECTOR_TOKEN` / `IGNIS_OPERATOR_TOKEN`, D1 `DB`, R2 `BUCKET`. Der öffentliche Dienst nimmt keine Operator-Browseraktionen an.

Die öffentliche Webapp wird durch `.github/workflows/pages.yml` auf **GitHub Pages** veröffentlicht. `uv run python -m scripts.prepare_site --github-pages` erzeugt die statischen Dateien. GitHub Pages führt keinen Python-Server und keine D1/R2-API aus: Diese Daten-API bleibt separat auf Sites; das alte Frontend leitet auf GitHub weiter. CORS erlaubt öffentliche GET-Abrufe von `https://kletterrn.github.io`, Schreibzugriffe bleiben authentifiziert und browserseitig gesperrt. Flask und Python verarbeiten lokale Daten. Gemeinsame Darstellung vor jedem Site-Build mit `uv run python -m scripts.prepare_site` aktualisieren. Unter `site/`: `npm ci`, `npm run db:generate` nur bei Schemaänderungen, `npm run build`. Migrationen liegen unter `site/drizzle/` und werden bei Sites-Veröffentlichung angewendet. Lokale Worker-Tests benötigen `site/.dev.vars` neben der gebauten Wrangler-Konfiguration: `Copy-Item .dev.vars dist/server/.dev.vars`. Diese Testdatei vor dem Packaging entfernen. Die Produktivveröffentlichung verwendet ausschließlich native Sites-Secrets.

Keine kostenpflichtigen Dienste oder Abonnements werden automatisch aktiviert. GitHub-Zeitpläne können sich verzögern und nach 60 Tagen Repository-Inaktivität deaktiviert werden. Der öffentliche Feedstatus zeigt den letzten Erfolg; 45 Minuten nach dem letzten erfolgreichen Abruf gilt er als veraltet. Rohbeobachtungen werden nach 90 Tagen gelöscht, geprüfte Ereignisse bleiben erhalten. Lokale Rohdateien werden nur bewusst vom Operator gelöscht; vorher Backup erstellen.

### Erfassungstakt

**Beobachtet, nicht geplant:** Der Zeitplan verlangt einen Lauf alle 15 Minuten. Zwischen dem 21.11.2026 07:29 UTC und dem 30.11.2026 22:57 UTC hat GitHub in 9,6 Tagen 30 Läufe gestartet statt rund 925, alle erfolgreich und jeweils etwa eine Minute lang. Die Abstände lagen zwischen 4,1 und 13,2 Stunden, im Median bei 8,3 Stunden. Die Daten der öffentlichen Seite sind deshalb meist mehrere Stunden alt. Nachprüfen: `gh run list --repo kletterrn/Ignis --workflow collect.yml --limit 30 --json createdAt,event,conclusion`.

- **Anzeige:** Ein alter, aber erfolgreicher Abruf heißt „veraltet“. Zahlen und Liste bleiben sichtbar, mit dem Alter des Datenstands („Letzter Abruf vor 11 Std. · Daten können veraltet sein“). „Nicht verfügbar“ steht nur dort, wo der letzte Abrufversuch beim Anbieter fehlgeschlagen ist oder die Seite keine Daten laden konnte. Die Schwelle von 45 Minuten ist unverändert.
- **Im Repository umgesetzt:** Ein geplanter Lauf sammelt bis zu dreimal im Abstand von 15 Minuten (rund 32 Minuten Laufzeit). `scripts/collect.py` begrenzt das auf höchstens vier Durchgänge; es gibt keine Dauerschleife. Startet ein geplanter Lauf weniger als zehn Minuten nach einer veröffentlichten Erfassung, endet er ohne Abruf. Manuelle Läufe sammeln einmal. Die Repository-Variable `IGNIS_COLLECT_ROUNDS` (1 bis 4) ändert die Zahl der Durchgänge ohne Codeänderung. Der Cron-Ausdruck bleibt, weil er die volle Stunde bereits meidet und kein anderes Muster nachweislich häufiger gestartet wird.
- **Wirkung und Grenze:** Ein gestarteter Lauf hält den Feed etwa 75 statt 45 Minuten aktuell. Bei einem Start alle acht Stunden bleibt der Datenstand trotzdem die meiste Zeit veraltet. Den 15-Minuten-Takt stellt das nicht her.
- **Nicht eingerichtet, nur beschrieben:** Einen verlässlichen Takt liefert nur ein Zeitgeber außerhalb von GitHub Actions, der den Workflow per `workflow_dispatch` auslöst. Dieses Repository legt dafür kein Konto und keinen Dienst an. Geeignet ist jeder Zeitgeber, den der Betreiber ohnehin betreibt: `gh workflow run collect.yml --repo kletterrn/Ignis` oder `POST https://api.github.com/repos/kletterrn/Ignis/actions/workflows/collect.yml/dispatches` mit `{"ref":"main"}` und einem fein abgestuften Token, das nur für dieses Repository „Actions: Read and write“ erlaubt. Alternativ startet die Windows-Aufgabenplanung `uv run python -m scripts.collect` direkt; das wirkt nur, solange der Rechner läuft, und braucht `IGNIS_SITE_URL` und `IGNIS_COLLECTOR_TOKEN` in der lokalen `.env`. Mit einem solchen Zeitgeber `IGNIS_COLLECT_ROUNDS` auf `1` setzen.

## Validierung und Grenzen

Siehe [VALIDATION.md](VALIDATION.md) und den [vollständigen Kamerabericht](validation/CAMERA_REFINEMENT.md). Der Worker kombiniert den fixierten Pyronear-Rauchdetektor mit einem separaten Flammenmodell. Flammenkandidaten benötigen zusätzlich eine ReXNet-Prüfung des Bildausschnitts. Fünf von acht räumlich passenden Samples derselben Klasse über mindestens vier Sekunden erzeugen einen lokalen Prüfhinweis; Wiederbereitschaft nach 30 Sekunden ohne positiven Befund. Rohscores sind keine Wahrscheinlichkeiten.

Auf **72 echten Videos** stieg die Erkennung positiver Clips von **11/41 auf 26/41**; fünf Fehlalarme blieben über **21,13 Minuten Negativmaterial** bestehen. Auf den 37 reservierten Clips: 5/21 →11/21 positive Clips, drei Fehlalarme unverändert. Schwacher Rauch bleibt schlecht erkannt. **Keine Einsatzfreigabe:** kein Alarm ist keine Entwarnung; Operatorprüfung bleibt nötig. Der Status zeigt Durchsatz, verworfene RTSP-Samples und Abweichungen zwischen gemeldeten und dekodierten Frames. Große Kameraaufnahmen bleiben auf dieser CPU unter 1 Bild/s.

```powershell
uv run python -m scripts.evaluate_refinement --fetch # 72 Videos + vier zusätzliche Kameraereignisse
uv run python -m scripts.evaluate_camera --fetch # historische erste Messung
uv run python -m scripts.fetch_validation
uv run python -m scripts.benchmark data/validation/manifest.csv
uv run python -m scripts.replay --fire-video data/camera-refinement/furg/hand_held_batteries_night.mp4
uv run python -m scripts.validate_perimeter kandidat.geojson referenz.geojson
```

HPWREN-FIgLib-Aufnahmen: © HPWREN / UCSD; FURG Fire Dataset: Steffens et al., CC0. Rohbilder, Videos und Modelle bleiben lokal und werden nicht veröffentlicht. Vier HPWREN-Ereignisse von 2026 liegen nach den fixierten YOLO-Gewichten von 2025; Trainingsüberschneidung der älteren FURG-Videos ist unbekannt. Protokoll, Quell-URLs, Dateiprüfsummen und Ergebnisse stehen unter `validation/`. Drittanbieter-Lizenzen einschließlich widersprüchlicher Modell-Lizenzangaben sind in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) dokumentiert.

Am 18.10.2026 wurden NASA (alle vier Quellen in GitHub Actions) und Copernicus OAuth + echter Vierband-Download erfolgreich geprüft. Zugangsdaten liegen ausschließlich in lokaler `.env` bzw. GitHub Secrets. Für Neuinstallationen müssen eigene Schlüssel gesetzt werden. Sentinel-Abfragen berücksichtigen ±15 Minuten um den STAC-Produktstart, da Kachelzeitpunkte abweichen; Zeitbasis und Szenen-ID bleiben beim Upload erhalten. Leere Abdeckung wird abgelehnt.

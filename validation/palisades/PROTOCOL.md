# Claude forecast: what was fixed before the runs of 4 December 2026

Written and committed before the first Claude run with the refined prompt on any test fire. DIAGNOSIS.md
explains why the first blind Palisades forecast (3 December 2026) was two to three times too large; this file
fixes how the refined method is tested, so that the test cannot be bent afterwards.

## Cases

- **Palisades** (7 January 2025). Known to the model from its training data, and the diagnosis was made on it.
  Every Palisades result made after the diagnosis is *refined after seeing the outcome*, not a blind forecast.
- **Test fires.** Every fire in the public CAL FIRE / Cal OES FIRIS heat-perimeter service
  (`CA_Perimeters_NIFC_FIRIS_public_view`, read on 4 December 2026) that
  1. was discovered after 30 June 2026, which is after the training cut-off of Claude Fable 5.2, so the model
     cannot remember it,
  2. has a discovery time and a point of origin in the NIFC WFIGS incident locations, and
  3. has at least three mapped heat perimeters within 12.5 hours of discovery.

  Three fires meet this: **Summit** (Los Angeles County, 10 July 2026), **Bug** (California-Nevada line,
  8 August 2026) and **Bouquet** (Los Angeles County, 3 October 2026). None was left out. A map that is over a
  fifth larger than a later map of the same fire contradicts it and is dropped (one case: an 11,405-acre
  outline of the Bug fire 2.1 hours after discovery, followed by 2,467 acres at 3.0 hours).

The test fires were fought, like Palisades; the forecasts are unsuppressed. Both methods carry that bias, so
the comparison between the methods is fair, but neither can be expected to match the mapped area.

## Inputs (cases.py)

- Ignition: WFIGS point of origin and discovery time (Palisades: CAL FIRE point, 10:30 PST).
- Weather: archived HRRR analysis at the ignition (Open-Meteo), hourly, from the hour before the start to
  twelve hours after it. Palisades also with the station weather of the first run.
- Fuels and terrain: LANDFIRE fuel models (2024 for Palisades, 2025 for the fires of 2026) and elevation.
- Fuel moisture, test fires: not measured. Dead 1-hour moisture = equilibrium moisture (Simard 1968) at the
  driest forecast hour plus one point, at least 2 %; 10-hour +1, 100-hour +3; live herbaceous 30 %, live woody
  70 %. Palisades keeps the values the physics models used (2/3/5/30/60 %).
- Map window of the refined prompt: 18 km square of 300 m cells; the ignition lies a quarter of the window
  from the upwind edge along the mean forecast wind. The window is fixed from the inputs, never from the
  mapped fire.
- The test fires get both prompts: the first one (`blind`: fuel shares, terrain summary, one polygon per
  hour) and the refined one (`grid`). Place and setting texts for the first prompt were written from the fuel
  and elevation maps before any run.

## Scoring (score.py)

Unchanged from the first run: on a 30 m grid, land only, per mapped perimeter the forecast area, its ratio to
the mapped area, the share of the mapped area it covers, and the Dice overlap. A polygon answer is taken at
the requested hour nearest to the map, a grid answer at the map's own time. The test fires are scored inside
their 18 km window.

## Runs

At most 8 workflow runs in total. Planned: one run of the refined prompt on Palisades to check that the
answer format works; then the method is frozen and committed; then one run with both prompts on the three
test fires and the refined prompt on Palisades; then one repeat of the same jobs to measure how much two
runs of the same prompt differ. If the format check forces a change to the prompt, that change is listed in
DIAGNOSIS.md. No result of a test fire is looked at before the method is frozen, and no change is made to the
method after a test fire has been run.

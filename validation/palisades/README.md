# Palisades Fire: Claude forecasts

What the physics models of the Palisades demo get at ignition (point, time, hourly weather, fuels and
terrain), given to Claude instead, with every tool switched off. Not a validation of anything; the page says
"nicht validiert" and that stays.

Read first: [DIAGNOSIS.md](DIAGNOSIS.md) (why the first forecast was two to three times too large, what was
changed, and that the change did not help on fires the model cannot know), [RESULTS.md](RESULTS.md)
(generated: every run against every mapped perimeter), [PROTOCOL.md](PROTOCOL.md) (the rules of the test,
fixed before the test fires were run).

## The runs

| What | Where | Status |
| --- | --- | --- |
| First blind run, 3 December 2026 (run 47221370826) | `claude_inputs_<weather>.json`, `claude_station.json`, `claude_hrrr.json` | Blind in the sense of "no lookup". Unchanged; `tests/test_palisades_forecast.py` guards the content. Claude recognised the fire. |
| Repeat of the first prompt on Palisades, 4 December | `runs/final-a/palisades__<weather>__blind.json` | Same prompt and inputs; shows the run-to-run spread. |
| Refined prompt on Palisades, 4 December, two runs | `runs/dev1/`, `runs/final-a/` (`palisades__<weather>__grid.json`) | **Refined after the outcome was known. Not a blind forecast.** |
| Both prompts on three fires of July to October 2026, two runs each | `runs/final-a/`, `runs/final-b/` | Blind in the full sense: after the model's training cut-off; Claude did not recognise them. |

Blind means without lookup. Claude was trained on data from after January 2025 and remembers the Palisades
Fire; both prompts ask it to say so and to predict from the inputs only, and every Palisades result has to be
shown with that caveat.

## The two prompts (`forecast.py`)

- `blind`, the first prompt: fuel shares within 2 and 8 km, a terrain summary, hourly weather; the answer is
  one polygon per requested hour.
- `grid`, the refined prompt: the same facts plus a coarse map (dominant fuel model, share without wildland
  fuel and mean elevation per 300 m cell on an 18 km square), wind at flame height, a fixed working order,
  and the answer as an arrival time per cell.

## Files

- `cases.json`, `cases.py`: the four fires; `fetch` downloads fuels and terrain (LANDFIRE), weather (HRRR
  through Open-Meteo), mapped perimeters (CAL FIRE / Cal OES FIRIS) once, `build` writes the prompt inputs
  from the committed files. `cases/<fire>/` holds them: `landscape.npz` (fuel model at 30 m, elevation at
  60 m), `observed.json`, `weather_hrrr.json`, `inputs_<prompt>_<weather>.json`.
- `forecast.py`: prompt, answer schema, format checks; standard library only. Used by
  `.github/workflows/claude-palisades-forecast.yml` (manual start; one job per fire, weather and prompt; each
  job checks out only this script and its one input file; results go to `runs/<label>/`).
- `score.py`: scoring on a 30 m grid, land only; writes `results.json` and `RESULTS.md`;
  `python score.py demo dev1 final-a` writes the refined Palisades run for the demo page.
- `diagnose.py`: the figures of DIAGNOSIS.md.

`cases.py`, `score.py` and `diagnose.py` need numpy (in `requirements-ci.txt`).

## Start a run

```
gh workflow run claude-palisades-forecast.yml --repo kletterrn/Ignis --ref <branch> \
  -f branch=<branch> -f label=<new label> -f jobs="palisades:hrrr:grid bug-2026:hrrr:blind"
```

It is paid from the repository owner's Claude plan. Three of the eight runs allowed for this work were used.

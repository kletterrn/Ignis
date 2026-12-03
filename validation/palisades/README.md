# Palisades Fire: blind Claude forecast

Inputs for the deck's Palisades demo: what the physics models get at ignition (point, time, hourly
weather, fuels and terrain), once with station weather (`claude_inputs_station.json`) and once with
HRRR weather (`claude_inputs_hrrr.json`).

`.github/workflows/claude-palisades-forecast.yml` (manual start) asks Claude through Claude Code for
the unsuppressed perimeters at 1, 3.68, 4.78, 7.78 and 12 hours, with no tool at all: no web search,
no web fetch, no file reading; the inputs are in the prompt (`forecast.py`). Results:
`claude_station.json` and `claude_hrrr.json` (perimeters as closed [lon, lat] rings, area in ha, head
direction, assumptions, uncertainty, the model that answered, the run, and format checks).

Blind means without lookup. Claude was trained on data from after January 2025 and may remember the
real fire; the system prompt asks it to say so in `uncertainty`, and the result should be shown with
that caveat.

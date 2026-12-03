"""Claude forecasts of a fire's first 12 hours from the inputs alone, run by
.github/workflows/claude-palisades-forecast.yml (Claude Code, the repository owner's Claude plan).

    python forecast.py plan --jobs "<case>:<weather>:<method> ..."     the job matrix for the workflow, one line of JSON
    python forecast.py prompt --case <case> --weather <weather> --method blind|grid
    python forecast.py schema --method blind|grid
    python forecast.py finish --case ... --weather ... --method ... --label <run label> --answer <file>
                              --model <name> [--execution <file>] [--run-url <url>]

Two methods:
  blind   the first prompt (3 December 2026): fuel shares and a terrain summary, answer as one polygon per hour.
          Palisades inputs: claude_inputs_<weather>.json; other cases: cases/<case>/inputs_blind_<weather>.json.
  grid    the refined prompt (4 December 2026, after DIAGNOSIS.md): a coarse map of fuels and terrain, wind at
          flame height, a step-by-step procedure, answer as arrival time per 300 m cell.
          Inputs: cases/<case>/inputs_grid_<weather>.json (built by cases.py).

Claude gets no tool at all in the workflow: no web search, no web fetch, no file reading; the inputs are in the
prompt. It may still remember a real fire that is in its training data (Palisades is; the test fires of July to
October 2026 are not); the prompt tells it to say so, and results are labelled accordingly. The first blind
Palisades answers stay in claude_<weather>.json; every later run is written to runs/<label>/.

This file needs the standard library only: the workflow checks out nothing but this script and one input file.
"""
import argparse
import datetime as dt
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent

SCHEMA = {
    "type": "object",
    "properties": {
        "perimeters": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "hours": {"type": "number"},
                    "area_ha": {"type": "number"},
                    "polygon": {"type": "array", "items": {"type": "array", "items": {"type": "number"}}},
                },
                "required": ["hours", "area_ha", "polygon"],
                "additionalProperties": False,
            },
        },
        "head_direction_deg": {"type": "number"},
        "key_assumptions": {"type": "array", "items": {"type": "string"}},
        "uncertainty": {"type": "string"},
    },
    "required": ["perimeters", "head_direction_deg", "key_assumptions", "uncertainty"],
    "additionalProperties": False,
}

SYSTEM = (
    "You are a wildland fire behaviour analyst. You receive the inputs available at the moment a fire "
    "starts: ignition point and time, hourly weather, fuels and terrain. Predict the unsuppressed fire "
    "perimeter at each requested hour. Reason from the inputs and from fire behaviour science "
    "(Rothermel surface spread, crown fire and spotting under the given wind and fuels). Do not use any "
    "memory you may have of how a real fire at this place and date developed; if you recognise it, say so "
    "in 'uncertainty' and still predict from the inputs only. Give each polygon as a closed ring of "
    "[longitude, latitude] pairs (WGS84), 12 to 40 vertices, and its area in hectares."
)

GRID_SCHEMA = {
    "type": "object",
    "properties": {
        "cells": {"type": "array", "items": {"type": "array", "items": {"type": "number"}}},
        "areas": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"hours": {"type": "number"}, "area_ha": {"type": "number"}},
                "required": ["hours", "area_ha"],
                "additionalProperties": False,
            },
        },
        "head_direction_deg": {"type": "number"},
        "key_assumptions": {"type": "array", "items": {"type": "string"}},
        "uncertainty": {"type": "string"},
    },
    "required": ["cells", "areas", "head_direction_deg", "key_assumptions", "uncertainty"],
    "additionalProperties": False,
}

GRID_SYSTEM = """You are a wildland fire behaviour analyst. You receive what is known at the moment a fire starts: ignition point and time, hourly weather, fuel moisture, and a coarse map of fuels and terrain. Predict where the unsuppressed fire will have burnt during the next {horizon} hours, cell by cell on the map's grid.

How the forecast is checked. It is compared with fire perimeters that aircraft map with infrared sensors. For every cell the fire reaches you give the hours after ignition at which the fire has taken the larger part of that cell; from then on the cell counts as burnt. A cell the fire only touches, crosses as a narrow tongue or reaches with single spot fires does not count until more than half of it is burning or burnt. Cells you do not list count as not burnt within {horizon} hours.

Work in this order, and put the numbers you used into 'key_assumptions':
1. Wind at flame height. Convert the hourly wind to the mid-flame wind of each fuel model that matters (wind note and fuel legend). Do not use the 10 m wind or the gusts as if they acted on the flames.
2. Rates of spread. For each fuel model that matters, estimate the head rate of spread hour by hour from the fuel model, the fuel moisture, the mid-flame wind and the slope (Rothermel surface spread; crown fire and spotting only where fuel and wind carry them). Take flank and backing rates from the head rate and the length-to-breadth ratio at that wind; widen them only for a stated reason such as a wind shift, and say by how much.
3. Route. Start in the ignition cell and follow the fire across the map hour by hour. Use each cell's own fuel, the elevation differences between neighbouring cells (slope with or against the wind, ridges, canyons that channel wind and fire) and the hourly changes of wind direction and speed.
4. Land without wildland fuel. Water and bare ground do not burn. Built-up land (NB1) has no fuel model: fire enters it by embers and spreads from building to building, in patches and at its own pace. It is neither a wall nor wildland fuel. Estimate that pace separately and state it. Use the grid of non-fuel tenths: a cell that is mostly built-up behaves differently from a wildland cell with a few houses. Say how far you let embers carry the fire across cells that do not burn.
5. No filling in. A fire is not a smooth ellipse. Leave out every cell the fire passes by, has not reached or holds only in part, even when the cells around it are burnt. Decide each cell on its own fuel and position.
6. Check. Count your cells at each check hour, compare the area (cells times {cell_ha:g} ha) with the rates of step 2, and correct the cells if they do not fit. Report these areas in 'areas'.

Do not use any memory you may have of how a real fire at this place and date developed; if you recognise it, say so in 'uncertainty' and still predict from the inputs only.

Answer. 'cells': one entry [row, col, hours] for every cell that burns within {horizon} hours, rows and columns as on the map (row 0 in the north, column 0 in the west), hours after ignition with one decimal; the ignition cell is [{row}, {col}, 0]. 'areas': the burnt area in hectares at each check hour. 'head_direction_deg': the compass bearing the head travels towards. 'key_assumptions': the rates, distances and rules you used, with numbers. 'uncertainty': what could make this forecast wrong, and by how much."""

TOOLS_NOTE = '\n\nYou have no tools in this run and need none: everything is below. Answer only with the structured output.'


def inputs_path(case, weather, method):
    if case == 'palisades' and method == 'blind':
        return f'validation/palisades/claude_inputs_{weather}.json'
    return f'validation/palisades/cases/{case}/inputs_{method}_{weather}.json'


def inputs_of(case, weather, method):
    return json.loads((HERE.parent.parent / inputs_path(case, weather, method)).read_text(encoding='utf-8'))


def prompt_of(case, weather, method):
    inputs = inputs_of(case, weather, method)
    head = 'System instructions (they replace any coding-assistant role for this task):\n'
    if method == 'blind':
        return (head + SYSTEM + TOOLS_NOTE + '\n\nInputs (JSON):\n' + json.dumps(inputs, ensure_ascii=False, indent=1)
                + f"\n\nPredict perimeters at hours {inputs['predict_hours']} after ignition.")
    grid = inputs['grid']
    system = GRID_SYSTEM.format(horizon=inputs['horizon_hours'], cell_ha=grid['cell_m'] ** 2 / 1e4, row=inputs['ignition']['row'], col=inputs['ignition']['col'])
    maps = {key: inputs[key] for key in ('fuel_grid', 'not_wildland_fuel_grid', 'elevation_grid')}
    facts = {key: value for key, value in inputs.items() if key not in maps}
    text = head + system + TOOLS_NOTE + '\n\nInputs (JSON):\n' + json.dumps(facts, ensure_ascii=False, indent=1)
    for key, title in (('fuel_grid', 'Fuel map'), ('not_wildland_fuel_grid', 'Share without wildland fuel'), ('elevation_grid', 'Elevation')):
        text += f"\n\n{title}. {maps[key]['note']}\n" + '\n'.join(maps[key]['rows'])
    return text + f"\n\nPredict the arrival time for every cell that burns within {inputs['horizon_hours']} hours. Check hours: {inputs['check_hours']}."


def cmd_plan(args):
    jobs = []
    for item in args.jobs.split():
        case, weather, method = item.split(':')
        if method not in ('blind', 'grid'):
            raise SystemExit(f'unknown method in {item}')
        if not (HERE.parent.parent / inputs_path(case, weather, method)).exists():
            raise SystemExit(f'no inputs for {item}')
        jobs.append({'case': case, 'weather': weather, 'method': method, 'inputs': inputs_path(case, weather, method)})
    if not jobs:
        raise SystemExit('no jobs')
    print(json.dumps({'include': jobs}, separators=(',', ':')))


def cmd_prompt(args):
    print(prompt_of(args.case, args.weather, args.method))


def cmd_schema(args):
    print(json.dumps(SCHEMA if args.method == 'blind' else GRID_SCHEMA, separators=(',', ':')))


def problems(result, hours):
    found = []
    got = sorted(round(p['hours'], 2) for p in result['perimeters'])
    if got != sorted(round(h, 2) for h in hours):
        found.append(f'hours {got} instead of {hours}')
    for p in result['perimeters']:
        ring = p['polygon']
        if not 13 <= len(ring) <= 41:
            found.append(f"{p['hours']} h: {len(ring)} points")
        if ring and ring[0] != ring[-1]:
            found.append(f"{p['hours']} h: ring not closed")
        if any(len(pt) != 2 or not (-180 <= pt[0] <= 180 and -90 <= pt[1] <= 90) for pt in ring):
            found.append(f"{p['hours']} h: a point is not [lon, lat]")
    return found


def grid_problems(result, inputs):
    """Format checks of a grid answer. Returns (problems, cleaned cells): the earliest time per cell, cells outside the map dropped."""
    found, best = [], {}
    rows, cols, horizon = inputs['grid']['rows'], inputs['grid']['cols'], inputs['horizon_hours']
    outside = malformed = late = 0
    for cell in result['cells']:
        if len(cell) != 3 or cell[0] != int(cell[0]) or cell[1] != int(cell[1]):
            malformed += 1; continue
        row, col, hours = int(cell[0]), int(cell[1]), float(cell[2])
        if not (0 <= row < rows and 0 <= col < cols):
            outside += 1; continue
        if not 0 <= hours <= horizon:
            late += 1; continue
        best[(row, col)] = min(hours, best.get((row, col), hours))
    if malformed: found.append(f'{malformed} entries are not [row, col, hours]')
    if outside: found.append(f'{outside} cells lie outside the map')
    if late: found.append(f'{late} cells have a time outside 0 to {horizon} h')
    if len(best) + malformed + outside + late != len(result['cells']):
        found.append(f"{len(result['cells']) - len(best) - malformed - outside - late} cells are listed more than once (earliest time kept)")
    if (inputs['ignition']['row'], inputs['ignition']['col']) not in best:
        found.append('the ignition cell is missing')
    cell_ha = inputs['grid']['cell_m'] ** 2 / 1e4
    for entry in result['areas']:
        counted = sum(1 for hours in best.values() if hours <= entry['hours'] + 1e-9) * cell_ha
        if abs(counted - entry['area_ha']) > max(2 * cell_ha, .1 * counted):
            found.append(f"{entry['hours']} h: states {entry['area_ha']:g} ha, its cells make {counted:g} ha")
    return found, [[row, col, hours] for (row, col), hours in sorted(best.items())]


def cmd_finish(args):
    path = pathlib.Path(args.answer)
    text = path.read_text(encoding='utf-8').strip() if path.exists() else ''
    name = f'{args.case}:{args.weather}:{args.method}'
    if not text:
        raise SystemExit(f'{name}: no structured answer came back (failed run or usage limit)')
    result = json.loads(text)
    if isinstance(result, str):
        result = json.loads(result)
    served = None
    if args.execution and pathlib.Path(args.execution).exists():
        try:
            for message in json.loads(pathlib.Path(args.execution).read_text(encoding='utf-8')):
                served = served or message.get('model') or (message.get('message') or {}).get('model')
        except (json.JSONDecodeError, AttributeError, TypeError):
            served = None
    inputs = inputs_of(args.case, args.weather, args.method)
    if args.method == 'blind':
        found = problems(result, inputs['predict_hours'])
        summary = [(p['hours'], round(p['area_ha'])) for p in result['perimeters']]
    else:
        found, cells = grid_problems(result, inputs)
        result['cells_as_answered'] = len(result['cells']); result['cells'] = cells
        result['grid'] = inputs['grid']; result['ignition_cell'] = [inputs['ignition']['row'], inputs['ignition']['col']]
        summary = [(a['hours'], round(a['area_ha'])) for a in result['areas']]
    result['case'] = args.case; result['weather'] = args.weather; result['method'] = args.method; result['label'] = args.label
    result['model'] = served or args.model
    result['model_requested'] = args.model
    result['route'] = 'GitHub Actions, anthropics/claude-code-action (Claude plan), no tools, inputs in the prompt'
    result['inputs'] = inputs_path(args.case, args.weather, args.method)
    result['generated'] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    result['run'] = args.run_url
    result['checks'] = found or ['ok']
    out = HERE / 'runs' / args.label
    out.mkdir(parents=True, exist_ok=True)
    (out / f'{args.case}__{args.weather}__{args.method}.json').write_text(json.dumps(result, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f"{name}: served by {result['model']}; areas {summary}; checks {result['checks']}")


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('plan').add_argument('--jobs', required=True)
    for command in ('prompt', 'schema', 'finish'):
        p = sub.add_parser(command)
        p.add_argument('--method', default='blind', choices=['blind', 'grid'])
        if command != 'schema':
            p.add_argument('--case', default='palisades')
            p.add_argument('--weather', required=True)
    f = sub.choices['finish']
    f.add_argument('--label', required=True)
    f.add_argument('--answer', required=True)
    f.add_argument('--model', default='')
    f.add_argument('--execution', default='')
    f.add_argument('--run-url', default='')
    args = parser.parse_args()
    {'plan': cmd_plan, 'prompt': cmd_prompt, 'schema': cmd_schema, 'finish': cmd_finish}[args.command](args)


if __name__ == '__main__':
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8')  # type: ignore[union-attr]
    main()

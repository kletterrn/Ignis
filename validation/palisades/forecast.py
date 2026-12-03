"""Blind Claude forecast of the Palisades Fire's first 12 hours, run by
.github/workflows/claude-palisades-forecast.yml (Claude Code, the repository owner's Claude plan).

    python forecast.py prompt --weather station|hrrr      the prompt, with the input file inline
    python forecast.py schema                              the answer schema, one line
    python forecast.py finish --weather station|hrrr --answer <file> --model <name> [--execution <file>] [--run-url <url>]
                                                           check the answer, write claude_<weather>.json

System prompt and schema are those of claude_predict.py (the API route, in the deck session's notes).
Claude gets no tool at all in the workflow: no web search, no web fetch, no file reading; the inputs
are in the prompt. It may still remember the real fire (it was trained on data from after January
2025); the system prompt tells it to say so, and the result is labelled accordingly.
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


def inputs_of(weather):
    return json.loads((HERE / f'claude_inputs_{weather}.json').read_text(encoding='utf-8'))


def cmd_prompt(args):
    inputs = inputs_of(args.weather)
    print('System instructions (they replace any coding-assistant role for this task):\n' + SYSTEM
          + '\n\nYou have no tools in this run and need none: everything is below. Answer only with the structured output.'
          + '\n\nInputs (JSON):\n' + json.dumps(inputs, ensure_ascii=False, indent=1)
          + f"\n\nPredict perimeters at hours {inputs['predict_hours']} after ignition.")


def cmd_schema(_):
    print(json.dumps(SCHEMA, separators=(',', ':')))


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


def cmd_finish(args):
    path = pathlib.Path(args.answer)
    text = path.read_text(encoding='utf-8').strip() if path.exists() else ''
    if not text:
        raise SystemExit(f'{args.weather}: no structured answer came back (failed run or usage limit)')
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
    hours = inputs_of(args.weather)['predict_hours']
    result['model'] = served or args.model
    result['model_requested'] = args.model
    result['route'] = 'GitHub Actions, anthropics/claude-code-action (Claude plan), no tools, inputs in the prompt'
    result['inputs'] = f'validation/palisades/claude_inputs_{args.weather}.json'
    result['generated'] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    result['run'] = args.run_url
    result['checks'] = problems(result, hours) or ['ok']
    (HERE / f'claude_{args.weather}.json').write_text(json.dumps(result, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f"{args.weather}: served by {result['model']}; perimeters {[(p['hours'], round(p['area_ha'])) for p in result['perimeters']]}; checks {result['checks']}")


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='command', required=True)
    p = sub.add_parser('prompt')
    p.add_argument('--weather', required=True, choices=['station', 'hrrr'])
    sub.add_parser('schema')
    f = sub.add_parser('finish')
    f.add_argument('--weather', required=True, choices=['station', 'hrrr'])
    f.add_argument('--answer', required=True)
    f.add_argument('--model', default='')
    f.add_argument('--execution', default='')
    f.add_argument('--run-url', default='')
    args = parser.parse_args()
    {'prompt': cmd_prompt, 'schema': cmd_schema, 'finish': cmd_finish}[args.command](args)


if __name__ == '__main__':
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8')
    main()

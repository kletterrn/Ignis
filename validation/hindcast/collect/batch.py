"""Research route through GitHub Actions (.github/workflows/claude-hindcast-research.yml).

The workflow runs Claude Code (anthropics/claude-code-action, the user's Claude plan) once per
candidate with web search and web fetch and a JSON schema for the answer; this script prepares those
runs and checks what comes back, with the same rules as research.py (the API route):

    python batch.py select --size 20 [--start-rank 1]   JSON list of the next candidates without a record
    python batch.py prompt --id <id>                     the prompt for one candidate
    python batch.py schema                               the answer schema, one line
    python batch.py verify --id <id> --answer <file> --model <name> [--execution <file>]
                                                         check the answer against its sources and write
                                                         research/<id>.json

Verification is the same as in research.py: every quote (and time quote) must occur on the page at the
cited URL, as this script downloads it, and the figure must occur in its quote. Claude Code's web fetch
hands Claude a processed page, not the raw text, so only the download counts here.
"""
import argparse
import datetime as dt
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import research  # noqa: E402  (same folder; does not need the anthropic package)

HERE = research.HERE
OUT = research.OUT

ACTIONS_RULES = """

Tools in this run: WebSearch and WebFetch only. WebFetch gives you a processed version of the page, so when you open a page, ask WebFetch to return word for word the sentences that state the burned area, the times, the start time and place, and the page's own date and time line. Copy quotes only from that verbatim text. A script downloads every cited page afterwards and rejects any quote it cannot find there word for word.

Your final answer is the structured output (the JSON schema given): it takes the place of the submit_fire tool. Use found=false and empty strings where nothing was found."""


def candidates():
    return json.loads((HERE / 'candidates.json').read_text(encoding='utf-8'))['candidates']


def cmd_select(args):
    todo = [c for c in candidates() if c['rank'] >= args.start_rank and not (OUT / f"{c['id']}.json").exists()]
    if args.region:
        todo = [c for c in todo if c['region'] == args.region]
    print(json.dumps([{'id': c['id']} for c in todo[:args.size]]))


def cmd_prompt(args):
    candidate = next(c for c in candidates() if c['id'] == args.id)
    task = research.task_text(candidate).replace('Then call submit_fire.', 'Then give your structured answer.')
    print(research.SYSTEM.replace('Finish by calling submit_fire exactly once.', 'Finish with the structured answer.') + ACTIONS_RULES + '\n\n---\n\n' + task)


def cmd_schema(_):
    print(json.dumps(research.SUBMIT['input_schema'], separators=(',', ':')))


def cmd_verify(args):
    candidate = next(c for c in candidates() if c['id'] == args.id)
    text = pathlib.Path(args.answer).read_text(encoding='utf-8').strip() if pathlib.Path(args.answer).exists() else ''
    try:
        submission = json.loads(text) if text else None
    except json.JSONDecodeError:
        submission = None
    if isinstance(submission, str):  # an output passed through twice arrives as a JSON string
        submission = json.loads(submission)
    served = None
    if args.execution and pathlib.Path(args.execution).exists():
        try:
            for message in json.loads(pathlib.Path(args.execution).read_text(encoding='utf-8')):
                served = served or message.get('model') or (message.get('message') or {}).get('model')
        except (json.JSONDecodeError, AttributeError, TypeError):
            served = None
    record = {'id': candidate['id'], 'route': 'GitHub Actions, anthropics/claude-code-action (Claude plan)', 'model': args.model, 'modelServed': served,
              'finished': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'costUsd': 0.0,
              'run': args.run_url, 'submission': submission,
              'verification': research.verify(candidate, submission, {}) if submission else None,
              'stopReason': 'answer' if submission else 'no structured answer (run failed, usage limit or no result)'}
    if not submission and not args.keep_empty:
        print(f'{args.id}: no answer; no record written, so a later batch retries it')
        return
    (OUT / f"{candidate['id']}.json").write_text(json.dumps(record, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    v = record['verification'] or {}
    print(f"{args.id}: reports {sum(r['verified'] for r in v.get('reports', []))}/{len(v.get('reports', []))} verified, outbreak {v.get('outbreak', {}).get('verified', '-')}")


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='command', required=True)
    s = sub.add_parser('select')
    s.add_argument('--size', type=int, default=20)
    s.add_argument('--start-rank', type=int, default=1)
    s.add_argument('--region', default='', choices=['', 'US', 'EU'])
    p = sub.add_parser('prompt')
    p.add_argument('--id', required=True)
    sub.add_parser('schema')
    v = sub.add_parser('verify')
    v.add_argument('--id', required=True)
    v.add_argument('--answer', required=True)
    v.add_argument('--model', default='')
    v.add_argument('--execution', default='')
    v.add_argument('--run-url', default='')
    v.add_argument('--keep-empty', action='store_true')
    args = parser.parse_args()
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8')
    OUT.mkdir(exist_ok=True)
    {'select': cmd_select, 'prompt': cmd_prompt, 'schema': cmd_schema, 'verify': cmd_verify}[args.command](args)


if __name__ == '__main__':
    main()

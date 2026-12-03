"""Claude researches each candidate fire on the web; the code checks every value against its source.

    uv run --no-project --with anthropic --with tzdata python validation/hindcast/collect/research.py \
        --limit 20 --budget-usd 300 [--concurrency 6] [--effort medium] [--only <id,...>]

Needs ANTHROPIC_API_KEY in the environment (read by the SDK; never written anywhere by this script).

For every candidate in candidates.json (in its fixed order) that has no record yet, Claude
(claude-opus-5-5, server-side web search and web fetch) looks for what the registers do not hold:
for US fires timed area reports and a fuel description (the outbreak time and place come from the
IRWIN record); for European fires also the outbreak time and place. Claude must hand in every value
with the URL it read and a verbatim quote, through the strict `submit_fire` tool.

Verification is done here, in code, not by Claude: a value counts as *verified* when its quote (and,
for times, the quoted time text) occurs in the text of the page at the cited URL — the page text
that web fetch returned in the same response, or else the page as this script downloads it. Text is
compared after dropping case, accents, spaces and punctuation; the number must occur in the quote.
Search snippets never verify anything.

Writes one record per candidate to collect/research/<id>.json (submission, verification, token use
and cost). Stops starting new candidates once the summed cost of all records reaches --budget-usd.
"""
import argparse
import asyncio
import datetime as dt
import html
import json
import pathlib
import re
import sys
import unicodedata
import urllib.request
from zoneinfo import ZoneInfo

# The SDK is imported in main(), so that batch.py (GitHub Actions route) can reuse the checks without it.

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / 'research'
MODEL = 'claude-opus-5-5'
# USD per million tokens (claude-opus-5-5, first-party API) and per web search.
PRICE = {'input': 4.0, 'output': 20.0, 'cache_read': 0.2, 'cache_write': 5.0, 'search': 0.01}
UA = 'Mozilla/5.0 (compatible; Ignis-hindcast-verifier/1.0)'

REPORT = {
    'type': 'object', 'additionalProperties': False,
    'required': ['value', 'unit', 'local_time', 'time_basis', 'quote', 'time_quote', 'url', 'publisher', 'published'],
    'properties': {
        'value': {'type': 'number', 'description': 'Burned area as stated in the source.'},
        'unit': {'type': 'string', 'enum': ['ha', 'acres', 'km2']},
        'local_time': {'type': 'string', 'description': 'Local clock time the figure applied, as YYYY-MM-DD HH:MM.'},
        'time_basis': {'type': 'string', 'enum': ['stated in source', 'publication or update time of the page']},
        'quote': {'type': 'string', 'description': 'Verbatim text from the page that contains the figure (one sentence or table row).'},
        'time_quote': {'type': 'string', 'description': 'Verbatim text from the same page that gives the time and date (may be the timestamp line).'},
        'url': {'type': 'string'}, 'publisher': {'type': 'string'}, 'published': {'type': 'string', 'description': 'Publication date of the page, YYYY-MM-DD.'}}}
SOURCED = lambda extra, required: {'type': 'object', 'additionalProperties': False, 'required': required + ['quote', 'url', 'publisher'],  # noqa: E731
                                   'properties': {**extra, 'quote': {'type': 'string'}, 'url': {'type': 'string'}, 'publisher': {'type': 'string'}}}
SUBMIT = {
    'name': 'submit_fire', 'strict': True,
    'description': 'Hand in what the sources say about this fire. Call exactly once, at the end. Use found=false and empty strings where nothing was found; never estimate.',
    'input_schema': {
        'type': 'object', 'additionalProperties': False,
        'required': ['same_event', 'timezone', 'outbreak', 'place', 'area_reports', 'fuel', 'notes'],
        'properties': {
            'same_event': {'type': 'object', 'additionalProperties': False, 'required': ['confident', 'reason'],
                           'properties': {'confident': {'type': 'boolean', 'description': 'True only if the sources clearly describe the fire given (place, date, size).'},
                                          'reason': {'type': 'string'}}},
            'timezone': {'type': 'string', 'description': 'IANA time zone of the local times, for example America/Denver.'},
            'outbreak': SOURCED({'found': {'type': 'boolean'}, 'local_time': {'type': 'string', 'description': 'local time as YYYY-MM-DD HH:MM'},
                                 'kind': {'type': 'string', 'enum': ['alarm or first call', 'first report or discovery', 'reported start', 'other', 'none']},
                                 'time_quote': {'type': 'string'}}, ['found', 'local_time', 'kind', 'time_quote']),
            'place': SOURCED({'description': {'type': 'string'}, 'lat': {'type': ['number', 'null']}, 'lon': {'type': ['number', 'null']}},
                             ['description', 'lat', 'lon']),
            'area_reports': {'type': 'array', 'items': REPORT, 'description': 'Burned area at known times, earliest first, at most 8.'},
            'fuel': SOURCED({'class': {'type': 'string', 'enum': ['conifer', 'broadleaf', 'heath', 'grass', 'shrub', 'peat', 'mixed', 'unknown']},
                             'description': {'type': 'string'}}, ['class', 'description']),
            'notes': {'type': 'string', 'description': 'Anything that limits use of the data: several seats of fire, re-ignition, conflicting figures.'}}}}

SYSTEM = """You research past wildfires for an open data set used to test a fire-spread model against reality. Accuracy matters more than completeness: an empty field is fine, a wrong value is not.

Rules:
- Use only what a source states. Never estimate, interpolate or convert times yourself beyond giving the local clock time.
- Every value needs a verbatim quote copied exactly (same words, same numbers) from the page at its URL, and you must have opened that page with web_fetch. Search-result snippets do not count. A script will check each quote against the page text; paraphrases fail.
- Prefer official sources: incident pages of fire agencies (InciWeb, CAL FIRE, state forestry, BLM/USFS, county sheriff or emergency management, national fire services, civil protection), then reputable news pages that show a date and time.
- Burned-area reports: the area at a known clock time, preferably in the first 48 hours after the start. For each, give the time the figure applied: a time stated in the text ("as of 6 p.m.", "by Tuesday evening" is not a time), otherwise the publication or update time shown on the page. Put the text that gives the time in time_quote (for example the "Updated Aug. 3, 2022 6:12 p.m." line). Skip figures with only a date.
- Make sure the sources describe the same fire (place, date, size); fires often share names.
- Be economical: a few targeted searches, then open the most promising pages. Search in the local language for European fires.
- Finish by calling submit_fire exactly once."""


def task_text(c):
    if c['region'] == 'US':
        return (f"Fire: {c['incidentName']} Fire, {c.get('county') or ''} County, {c['state']}, USA ({c.get('complex') or 'not part of a complex'}).\n"
                f"Official record (IRWIN via NIFC WFIGS): discovered {c['discoveryLocal']} ({c['discoveryUtc']} UTC) at {c['origin'][1]}, {c['origin'][0]}; "
                f"mapped perimeter {c['scarAcres']} acres; fuel per record: {c.get('fuelModel') or c.get('fuelGroup') or 'not recorded'}; protecting agency {c.get('agency') or '?'}.\n"
                f"Local time zone is probably {c['timezone']}.\n\n"
                "Find: (1) burned-area reports at known clock times, especially in the first 48 hours after discovery; "
                "(2) the vegetation that burned (fuel), as described by a source; (3) whether a source gives a different start time or place "
                "(fill outbreak/place only if a source states them; the record above is already known). Then call submit_fire.")
    shares = ', '.join(f'{k} {v} %' for k, v in c['landCoverShares'].items())
    return (f"Fire: burned area mapped by EFFIS (European Forest Fire Information System) near {c.get('commune')}, {c.get('province')}, {c['country'].replace('_', ' ')}.\n"
            f"EFFIS: first satellite detection {c['effisFireDateUtc']} (UTC; the fire may have started hours earlier), mapped area {c['scarHa']} ha, "
            f"bounding box lon {c['bbox'][0]}-{c['bbox'][2]}, lat {c['bbox'][1]}-{c['bbox'][3]}; land cover of the scar: {shares}.\n"
            f"Local time zone is probably {c['timezone']}.\n\n"
            "Find: (1) the outbreak: local clock time of the alarm, first call or first report, with a quote; (2) where it started "
            "(a described place; coordinates only if a source gives them); (3) burned-area reports at known clock times, especially in the first 48 hours; "
            "(4) the vegetation that burned. If you cannot identify this fire with confidence, say so in same_event and submit what you have. Then call submit_fire.")


# ---- verification ------------------------------------------------------------------------------------
def norm(text):
    text = unicodedata.normalize('NFKD', html.unescape(text or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^0-9a-z]+', '', text)


def url_key(url):
    url = (url or '').strip().split('#')[0]
    url = re.sub(r'^https?://(www\.)?', '', url)
    return url.rstrip('/').lower()


def page_text_from_html(body):
    body = re.sub(r'(?is)<(script|style|noscript)[^>]*>.*?</\1>', ' ', body)
    meta = ' '.join(re.findall(r'(?i)<meta[^>]+content="([^"]{4,300})"', body))  # published/updated times often live here
    times = ' '.join(re.findall(r'(?i)<time[^>]*datetime="([^"]+)"', body))
    return html.unescape(re.sub(r'(?s)<[^>]+>', ' ', body)) + ' ' + meta + ' ' + times


DOWNLOADED = {}


def download_text(url):
    key = url_key(url)
    if key in DOWNLOADED:
        return DOWNLOADED[key]
    text = ''
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en,de,fr,es,pt,it,el,pl,nl;q=0.5'}), timeout=40) as response:
            kind = response.headers.get('Content-Type', '')
            raw = response.read(8_000_000)
            if 'pdf' not in kind:
                text = page_text_from_html(raw.decode(response.headers.get_content_charset() or 'utf-8', 'replace'))
    except Exception:  # noqa: BLE001 - an unreachable page simply verifies nothing
        text = ''
    DOWNLOADED[key] = text
    return text


def fetched_pages(content_dicts):
    """Page texts that the web fetch tool returned in the conversation, by URL."""
    pages = {}
    for block in content_dicts:
        if block.get('type') != 'web_fetch_tool_result':
            continue
        result = block.get('content') or {}
        if result.get('type') != 'web_fetch_result':
            continue
        document = result.get('content') or {}
        source = document.get('source') or {}
        text = source.get('data') if source.get('type') == 'text' else ''
        if isinstance(text, list):
            text = ' '.join(part.get('text', '') for part in text if isinstance(part, dict))
        if text:
            pages[url_key(result.get('url'))] = (pages.get(url_key(result.get('url')), '') + ' ' + text)
    return pages


def number_in(value, quote):
    digits = re.sub(r'\.0+$', '', f'{value}')
    q = norm(quote)
    return re.sub(r'[^0-9]', '', digits) in q or re.sub(r'[^0-9]', '', f'{value:,.0f}') in q


def check(url, quotes, pages):
    """Each quote must occur on the page at `url`. Returns (verified, how)."""
    quotes = [q for q in quotes if q and len(norm(q)) >= 4]
    if not url or not quotes:
        return False, 'no url or quote'
    for how, text in (('web fetch in the same response', pages.get(url_key(url), '')), ('downloaded by the verifier', None)):
        if text is None:
            text = download_text(url)
        if text and all(norm(q) in norm(text) for q in quotes):
            return True, how
    return False, 'quote not found on the page' if (pages.get(url_key(url)) or DOWNLOADED.get(url_key(url))) else 'page not readable'


def to_utc(local, zone):
    try:
        moment = dt.datetime.strptime(local.strip()[:16], '%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo(zone))
    except Exception:  # noqa: BLE001
        return None
    return moment.astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def verify(candidate, submission, pages):
    zone = submission.get('timezone') or candidate['timezone']
    try:
        ZoneInfo(zone)
    except Exception:  # noqa: BLE001
        zone = candidate['timezone']
    out = {'timezone': zone, 'reports': []}
    for report in submission.get('area_reports') or []:
        ok, how = check(report['url'], [report['quote'], report['time_quote']], pages)
        has_number = number_in(report['value'], report['quote'])
        out['reports'].append({'utc': to_utc(report['local_time'], zone), 'verified': ok and has_number, 'how': how if has_number else 'figure not in the quote'})
    o = submission.get('outbreak') or {}
    if o.get('found'):
        ok, how = check(o['url'], [o['quote'], o.get('time_quote')], pages)
        out['outbreak'] = {'utc': to_utc(o['local_time'], zone), 'verified': ok, 'how': how}
    p = submission.get('place') or {}
    if p.get('description') and p.get('url'):
        ok, how = check(p['url'], [p['quote']], pages)
        out['place'] = {'verified': ok, 'how': how}
    f = submission.get('fuel') or {}
    if f.get('class') not in (None, 'unknown') and f.get('url'):
        ok, how = check(f['url'], [f['quote']], pages)
        out['fuel'] = {'verified': ok, 'how': how}
    return out


# ---- one candidate -----------------------------------------------------------------------------------
def cost_of(usage):
    u = usage
    searches = (getattr(getattr(u, 'server_tool_use', None), 'web_search_requests', 0) or 0)
    return (u.input_tokens * PRICE['input'] + u.output_tokens * PRICE['output'] + (u.cache_read_input_tokens or 0) * PRICE['cache_read']
            + (u.cache_creation_input_tokens or 0) * PRICE['cache_write']) / 1e6 + searches * PRICE['search'], searches


async def research(client, candidate, effort):
    tools = [{'type': 'web_search_20260209', 'name': 'web_search', 'max_uses': 5},
             {'type': 'web_fetch_20260209', 'name': 'web_fetch', 'max_uses': 6, 'max_content_tokens': 15000}, SUBMIT]
    messages = [{'role': 'user', 'content': task_text(candidate)}]
    record = {'id': candidate['id'], 'model': MODEL, 'effort': effort, 'started': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
              'costUsd': 0.0, 'searches': 0, 'tokens': {'input': 0, 'output': 0, 'cacheRead': 0, 'cacheWrite': 0}, 'turns': 0}
    all_content, submission, nudged = [], None, False
    for _ in range(8):
        response = await client.beta.messages.create(
            model=MODEL, max_tokens=16000, betas=['server-side-fallback-2026-07-01'], fallbacks='default',
            system=[{'type': 'text', 'text': SYSTEM, 'cache_control': {'type': 'ephemeral'}}],
            output_config={'effort': effort}, tools=tools, messages=messages)
        record['turns'] += 1
        record['modelServed'] = response.model
        cost, searches = cost_of(response.usage)
        record['costUsd'] += cost
        record['searches'] += searches
        for key, attr in (('input', 'input_tokens'), ('output', 'output_tokens'), ('cacheRead', 'cache_read_input_tokens'), ('cacheWrite', 'cache_creation_input_tokens')):
            record['tokens'][key] += getattr(response.usage, attr) or 0
        content = [block.to_dict() for block in response.content]
        all_content += content
        record['stopReason'] = response.stop_reason
        if response.stop_reason == 'refusal':
            break
        calls = [b for b in content if b.get('type') == 'tool_use' and b.get('name') == 'submit_fire']
        if calls:
            submission = calls[0]['input']
            break
        messages.append({'role': 'assistant', 'content': response.content})
        if response.stop_reason == 'pause_turn':
            continue
        if response.stop_reason == 'tool_use':  # an unexpected client tool call: answer it so the turn can go on
            messages.append({'role': 'user', 'content': [{'type': 'tool_result', 'tool_use_id': b['id'], 'content': 'Unknown tool.', 'is_error': True}
                                                         for b in content if b.get('type') == 'tool_use']})
            continue
        if nudged:
            break
        nudged = True
        messages.append({'role': 'user', 'content': 'Call submit_fire now with what you found (empty strings and found=false where nothing was found).'})
    pages = fetched_pages(all_content)
    record['fetchedUrls'] = sorted(pages)
    record['searchQueries'] = [b.get('input', {}).get('query') for b in all_content if b.get('type') == 'server_tool_use' and b.get('name') == 'web_search']
    record['submission'] = submission
    record['verification'] = await asyncio.to_thread(verify, candidate, submission, pages) if submission else None
    record['finished'] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    record['costUsd'] = round(record['costUsd'], 4)
    return record


def spent():
    return sum(json.loads(path.read_text(encoding='utf-8')).get('costUsd', 0) for path in OUT.glob('*.json'))


async def main():
    import anthropic
    parser = argparse.ArgumentParser()
    parser.add_argument('--limit', type=int, default=20, help='new candidates to research in this run')
    parser.add_argument('--budget-usd', type=float, required=True, help='stop starting candidates when all records together cost this much')
    parser.add_argument('--concurrency', type=int, default=6)
    parser.add_argument('--effort', default='medium', choices=['low', 'medium', 'high', 'xhigh', 'max'])
    parser.add_argument('--only', default='')
    parser.add_argument('--region', default='', choices=['', 'US', 'EU'])
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True)
    candidates = json.loads((HERE / 'candidates.json').read_text(encoding='utf-8'))['candidates']
    only = set(filter(None, args.only.split(',')))
    todo = [c for c in candidates if (not only or c['id'] in only) and (not args.region or c['region'] == args.region) and not (OUT / f"{c['id']}.json").exists()][:args.limit]
    total = spent()
    print(f'{len(todo)} candidates to research; spent so far ${total:.2f} of ${args.budget_usd:.2f}', flush=True)
    client = anthropic.AsyncAnthropic(max_retries=4, timeout=900)
    gate, lock, state = asyncio.Semaphore(args.concurrency), asyncio.Lock(), {'total': total, 'done': 0}

    async def one(candidate):
        async with gate:
            async with lock:
                if state['total'] >= args.budget_usd:
                    return
            try:
                record = await research(client, candidate, args.effort)
            except anthropic.BadRequestError as error:
                print(f"{candidate['id']}: bad request {error.message}", flush=True)
                return
            except (anthropic.APIStatusError, anthropic.APIConnectionError) as error:
                print(f"{candidate['id']}: API error {error}", flush=True)
                return
            (OUT / f"{candidate['id']}.json").write_text(json.dumps(record, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
            async with lock:
                state['total'] += record['costUsd']
                state['done'] += 1
                v = record['verification'] or {}
                print(f"[{state['done']}/{len(todo)}] {candidate['id']}: ${record['costUsd']:.3f}, {record['searches']} searches, "
                      f"reports {sum(r['verified'] for r in v.get('reports', []))}/{len(v.get('reports', []))} verified, "
                      f"outbreak {v.get('outbreak', {}).get('verified', '-')}, total ${state['total']:.2f}", flush=True)

    await asyncio.gather(*(one(c) for c in todo))
    print(f'Done: {state["done"]} researched, spent ${state["total"]:.2f}', flush=True)


if __name__ == '__main__':
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8')
    asyncio.run(main())

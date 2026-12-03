"""Score Claude's forecasts against the mapped infrared perimeters, on a 30 m grid, land only.

    python score.py                                score the first blind run and everything in runs/; write results.json, print the tables
    python score.py demo <label> [<repeat label>]  write the refined Palisades run of runs/<label>/ for the demo page

Measures per mapped perimeter (the same three the demo has shown since the first run):
  model_ha        forecast area on land; water cells (LANDFIRE open water and the sea outside the data) are removed
  ratio           model_ha divided by the mapped area
  covered_share   share of the mapped area that the forecast covers
  dice            2 x overlap / (forecast area + mapped area)

A polygon answer (method blind) is taken at the requested hour nearest to the map; a grid answer (method grid)
counts every 300 m cell whose arrival time is not after the map. Palisades is scored on the demo's display grid
(static/demo/palisades/data.json), the test fires on their 18 km window. 'ceiling' is the best a 300 m grid can
reach: the mapped perimeter itself, put on the grid by the majority rule of the prompt.

Needs numpy.
"""
import json
import math
import pathlib
import sys

import numpy as np

import cases

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
HA = cases.FINE ** 2 / 1e4


class Field:
    """The 30 m scoring grid of a case: cell centres in metres east and north of the ignition."""

    def __init__(self, name):
        self.name = name
        self.case = cases.CASES['cases'][name]
        self.lon, self.lat = self.case['ignition']['lon'], self.case['ignition']['lat']
        self.kx, self.ky = cases.scale(self.lat)
        land = cases.landscape(name)
        hourly = cases.hourly_weather(self.case, name, next(iter(self.case['weather'])))
        self.window = cases.window(self.case, cases.mean_wind_from(hourly[1:]))
        if name == 'palisades':
            g = json.loads((ROOT / 'static/demo/palisades/data.json').read_text(encoding='utf-8'))['grid']
            self.x0, self.y1, self.nx, self.ny = g['x0'], g['y1'], g['nx'], g['ny']
        else:
            self.x0, self.y1 = self.window['x0'], self.window['y1']
            self.nx = self.ny = round(cases.WINDOW / cases.FINE)
        self.xs = self.x0 + (np.arange(self.nx) + .5) * cases.FINE
        self.ys = self.y1 - (np.arange(self.ny) + .5) * cases.FINE
        rows = np.floor((land['y1'] - self.ys) / cases.FINE).astype(int); cols = np.floor((self.xs - land['x0']) / cases.FINE).astype(int)
        self.fuel = land['fuel'][np.ix_(rows, cols)]
        self.water = (self.fuel == cases.WATER) | (self.fuel < 0)
        self.urban = self.fuel == 91
        # coarse cell of every scoring cell (-1 outside the window)
        n = round(cases.WINDOW / cases.COARSE)
        cc = np.floor((self.xs - self.window['x0']) / cases.COARSE).astype(int); cr = np.floor((self.window['y1'] - self.ys) / cases.COARSE).astype(int)
        self.coarse_col = np.where((cc >= 0) & (cc < n), cc, -1); self.coarse_row = np.where((cr >= 0) & (cr < n), cr, -1)
        self.n = n

    def ring_mask(self, ring_xy):
        """Even-odd fill of one ring given in grid metres; a cell is inside if its centre is."""
        ring = np.asarray(ring_xy, float)
        xa, ya = ring[:, 0], ring[:, 1]; xb, yb = np.roll(xa, -1), np.roll(ya, -1)
        count = np.zeros((self.ny, self.nx + 1), np.int32)
        for k in range(len(ring)):
            if ya[k] == yb[k]:
                continue
            lo, hi = min(ya[k], yb[k]), max(ya[k], yb[k])
            rows = np.nonzero((self.ys >= lo) & (self.ys < hi))[0]
            if not len(rows):
                continue
            x = xa[k] + (self.ys[rows] - ya[k]) * (xb[k] - xa[k]) / (yb[k] - ya[k])
            first = np.clip(np.ceil((x - self.x0) / cases.FINE - .5).astype(int), 0, self.nx)     # first cell centre right of the crossing
            np.add.at(count, (rows, first), 1)
        return (np.cumsum(count, axis=1)[:, :self.nx] % 2) == 1

    def lonlat_mask(self, polygons):
        """Polygons as in GeoJSON (list of polygons, each a list of rings of [lon, lat]); holes are respected."""
        mask = np.zeros((self.ny, self.nx), bool)
        for poly in polygons:
            inside = np.zeros((self.ny, self.nx), bool)
            for ring in poly:
                r = np.asarray(ring, float)
                inside ^= self.ring_mask(np.c_[(r[:, 0] - self.lon) * self.kx, (r[:, 1] - self.lat) * self.ky])
            mask |= inside
        return mask

    def cell_mask(self, coarse_bool):
        """A boolean 300 m grid (rows north to south) on the scoring grid."""
        ok = (self.coarse_row[:, None] >= 0) & (self.coarse_col[None, :] >= 0)
        return ok & coarse_bool[np.clip(self.coarse_row, 0, None)[:, None], np.clip(self.coarse_col, 0, None)[None, :]]

    def to_coarse(self, mask):
        """Majority rule of the prompt: a 300 m cell is burnt when more than half of its land lies inside the mask."""
        burnt = np.zeros((self.n, self.n)); land = np.zeros((self.n, self.n))
        ok = (self.coarse_row[:, None] >= 0) & (self.coarse_col[None, :] >= 0) & ~self.water
        r = np.broadcast_to(self.coarse_row[:, None], mask.shape)[ok]; c = np.broadcast_to(self.coarse_col[None, :], mask.shape)[ok]
        np.add.at(land, (r, c), 1); np.add.at(burnt, (r, c), mask[ok])
        return burnt > land / 2

    def observed(self):
        data = json.loads((cases.case_dir(self.name) / 'observed.json').read_text(encoding='utf-8'))
        return {m['minutes']: {'acres': m['acres'], 'polygons': len(m['polygons']), 'mask': self.lonlat_mask(m['polygons'])} for m in data['maps']}

    def answer_mask(self, answer, minutes):
        """(mask on land, hours used, hectares on water that were removed)"""
        if 'cells' in answer:
            coarse = np.zeros((self.n, self.n), bool)
            for row, col, hours in answer['cells']:
                if hours * 60 <= minutes + .5:
                    coarse[int(row), int(col)] = True
            mask, used = self.cell_mask(coarse), round(minutes / 60, 2)
        else:
            p = min(answer['perimeters'], key=lambda q: abs(q['hours'] * 60 - minutes))
            mask, used = self.lonlat_mask([[p['polygon']]]), p['hours']
        return mask & ~self.water, used, float((mask & self.water).sum() * HA)


def measures(mask, observed):
    inter = (mask & observed).sum()
    return {'model_ha': round(float(mask.sum() * HA)), 'ratio': round(float(mask.sum() / observed.sum()), 2),
            'covered_share': round(float(inter / observed.sum()), 2), 'dice': round(float(2 * inter / (mask.sum() + observed.sum())), 2)}


def score_answer(field, observed, answer, limit_minutes=720):
    out = {}
    for minutes, obs in sorted(observed.items()):
        if minutes > limit_minutes:
            continue
        mask, used, sea = field.answer_mask(answer, minutes)
        out[str(minutes)] = {'hours_used': used, **measures(mask, obs['mask']), 'sea_ha_removed': round(sea)}
        if 'perimeters' in answer:
            out[str(minutes)]['stated_ha'] = round(min(answer['perimeters'], key=lambda q: abs(q['hours'] * 60 - minutes))['area_ha'])
    return out


def collect():
    """All answers: (case, weather, method, label, path)."""
    found = [('palisades', weather, 'blind', 'first blind run', HERE / f'claude_{weather}.json') for weather in ('station', 'hrrr')]
    for path in sorted((HERE / 'runs').glob('*/*.json')):
        case, weather, method = path.stem.split('__')
        found.append((case, weather, method, path.parent.name, path))
    return found


def main():
    fields, results = {}, {'cases': {}, 'runs': []}
    for case, weather, method, label, path in collect():
        if case not in fields:
            field = Field(case); obs = field.observed(); fields[case] = (field, obs)
            entry = {'observed': {}, 'ceiling_300m': {}}
            for minutes, o in sorted(obs.items()):
                entry['observed'][str(minutes)] = {'acres': o['acres'], 'ha_on_grid': round(float(o['mask'].sum() * HA)),
                                                   'urban_share': round(float((o['mask'] & field.urban).sum() / o['mask'].sum()), 2)}
                if minutes <= 720:
                    entry['ceiling_300m'][str(minutes)] = measures(field.cell_mask(field.to_coarse(o['mask'])) & ~field.water, o['mask'])
            results['cases'][case] = entry
        field, obs = fields[case]
        answer = json.loads(path.read_text(encoding='utf-8'))
        results['runs'].append({'case': case, 'weather': weather, 'method': method, 'label': label, 'file': path.relative_to(ROOT).as_posix(),
                                'model': answer.get('model'), 'checks': answer.get('checks'), 'score': score_answer(field, obs, answer)})
    (HERE / 'results.json').write_text(json.dumps(results, indent=1) + '\n', encoding='utf-8')
    (HERE / 'RESULTS.md').write_text(report(results), encoding='utf-8')
    for case, entry in results['cases'].items():
        print(f"\n{case}: mapped", {m: o['ha_on_grid'] for m, o in entry['observed'].items()}, '| 300 m ceiling dice', {m: c['dice'] for m, c in entry['ceiling_300m'].items()})
        for run in results['runs']:
            if run['case'] == case:
                print(f"  {run['weather']:8s}{run['method']:6s}{run['label']:16s}", '  '.join(f"{m}: {s['model_ha']} ha x{s['ratio']} cov {s['covered_share']} dice {s['dice']}" for m, s in run['score'].items()), '' if run['checks'] == ['ok'] else run['checks'])


TITLES = {'palisades': 'Palisades Fire, 7 January 2025 (known to the model; refined runs are not blind)',
          'summit-2026': 'Summit Fire, 10 July 2026 (test fire, after the training cut-off)',
          'bug-2026': 'Bug Fire, 8 August 2026 (test fire, after the training cut-off)',
          'bouquet-2026': 'Bouquet Fire, 3 October 2026 (test fire, after the training cut-off)'}
PROMPT = {'blind': 'first prompt', 'grid': 'refined prompt'}


def report(results):
    """RESULTS.md: every run against every mapped perimeter, and the typical miss per prompt."""
    lines = ['# Claude forecasts against the mapped perimeters', '',
             'Generated by `python score.py` from the answers in this folder; do not edit. Area on land in hectares, with its',
             'ratio to the mapped area; "covered" is the share of the mapped area inside the forecast; Dice is the overlap',
             '(1 = identical, 0 = disjoint). The first prompt answers with one polygon per hour, the refined prompt with an',
             'arrival time per 300 m cell. "Best possible on the grid" is the mapped perimeter itself on that 300 m grid.', '']
    for case, entry in results['cases'].items():
        maps = [m for m in entry['observed'] if int(m) <= 720]
        lines += [f'## {TITLES.get(case, case)}', '', '| Run | ' + ' | '.join(f"{m} min, mapped {entry['observed'][m]['ha_on_grid']:,} ha" for m in maps) + ' |',
                  '| --- |' + ' --- |' * len(maps)]
        for run in results['runs']:
            if run['case'] != case:
                continue
            cells = [f"{s['model_ha']:,} ha, x{s['ratio']:.2f}, covered {s['covered_share']:.0%}, Dice {s['dice']:.2f}" for s in (run['score'][m] for m in maps)]
            flag = '' if run['checks'] == ['ok'] else ' (format: ' + '; '.join(run['checks']) + ')'
            lines.append(f"| {PROMPT[run['method']]}, {run['weather']} weather, {run['label']}{flag} | " + ' | '.join(cells) + ' |')
        lines += ['| best possible on the grid | ' + ' | '.join(f"x{c['ratio']:.2f}, Dice {c['dice']:.2f}" for c in (entry['ceiling_300m'][m] for m in maps)) + ' |', '']
    lines += ['## Typical miss per prompt', '',
              'Over all mapped perimeters of a fire and all runs of a prompt: the typical factor between forecast and mapped area',
              '(geometric mean of the larger of ratio and 1/ratio), the bias (geometric mean of the ratio; above 1 = too large),',
              'the mean covered share and the mean Dice. "Runs apart" is the typical factor between the areas of two runs of the',
              'same job.', '', '| Fire | Prompt | Runs | Typical factor | Bias | Covered | Dice | Runs apart |', '| --- | --- | --- | --- | --- | --- | --- | --- |']
    for (case, method), row in summarise(results).items():
        apart = f"x{row['apart']:.2f}" if row['apart'] else 'one run'
        lines.append(f"| {case} | {PROMPT[method]} | {row['runs']} | {row['factor']:.2f} | {row['bias']:.2f} | {row['covered']:.0%} | {row['dice']:.2f} | {apart} |")
    return '\n'.join(lines) + '\n'


def summarise(results):
    groups = {}
    for run in results['runs']:
        groups.setdefault((run['case'], run['method']), []).append(run)
    gm = lambda values: math.exp(sum(math.log(v) for v in values) / len(values))
    summary = {}
    for key, runs in groups.items():
        rows = [s for run in runs for s in run['score'].values()]
        jobs = {}
        for run in runs:
            jobs.setdefault(run['weather'], []).append(run)
        pairs = [max(a['score'][m]['model_ha'], b['score'][m]['model_ha'], 1) / max(1, min(a['score'][m]['model_ha'], b['score'][m]['model_ha']))
                 for group in jobs.values() for k, a in enumerate(group) for b in group[k + 1:] for m in a['score']]
        summary[key] = {'runs': len(runs), 'factor': gm([max(s['ratio'], 1 / max(s['ratio'], .01)) for s in rows]), 'bias': gm([max(s['ratio'], .01) for s in rows]),
                        'covered': sum(s['covered_share'] for s in rows) / len(rows), 'dice': sum(s['dice'] for s in rows) / len(rows), 'apart': gm(pairs) if pairs else None}
    return summary


def demo(label, repeat_label=None):
    """Write the refined Palisades run for the demo page: static/demo/palisades/claude_refined_<weather>.json."""
    field = Field('palisades'); obs = field.observed()
    for weather in ('station', 'hrrr'):
        answer = json.loads((HERE / 'runs' / label / f'palisades__{weather}__grid.json').read_text(encoding='utf-8'))
        out = {key: answer[key] for key in ('cells', 'areas', 'head_direction_deg', 'key_assumptions', 'uncertainty', 'model', 'route', 'inputs', 'generated', 'run', 'checks', 'label')}
        out['status'] = 'Refined after the outcome was known (DIAGNOSIS.md); not a blind forecast.'
        out['grid'] = {'x0': field.window['x0'], 'y1': field.window['y1'], 'cell': cases.COARSE, 'rows': field.n, 'cols': field.n}
        out['score'] = score_answer(field, obs, answer)
        if repeat_label:
            again = json.loads((HERE / 'runs' / repeat_label / f'palisades__{weather}__grid.json').read_text(encoding='utf-8'))
            out['repeat'] = score_answer(field, obs, again); out['repeat_run'] = again['run']
        (ROOT / f'static/demo/palisades/claude_refined_{weather}.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + chr(10), encoding='utf-8')
        print('demo file', weather, {m: (s['model_ha'], s['dice']) for m, s in out['score'].items()})


if __name__ == '__main__':
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8')  # type: ignore[union-attr]
    if len(sys.argv) > 1 and sys.argv[1] == 'demo':
        demo(*sys.argv[2:4])
    else:
        main()

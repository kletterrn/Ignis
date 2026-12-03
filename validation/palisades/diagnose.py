"""Where the first blind Palisades forecast went wrong: the figures behind DIAGNOSIS.md.

    python diagnose.py

Reads the committed files only: the first blind answers (claude_<weather>.json), the mapped infrared perimeters
(cases/palisades/observed.json), LANDFIRE fuels (cases/palisades/landscape.npz) and the FARSITE and Ignis
arrival grids of the demo (static/demo/palisades/data.json). Needs numpy.
"""
import json
import math
import sys

import numpy as np

import score

AXIS = 205          # bearing the fire travelled towards (downwind of the mean wind of the first hours), degrees
MAPS = (221, 287, 467)


def hull_mask(field, mask):
    """Convex hull of the burnt cells (Andrew's monotone chain on the outline cells), filled on the grid."""
    rows, cols = np.nonzero(mask)
    pts = sorted(set(zip(field.xs[cols].tolist(), field.ys[rows].tolist())))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    def half(points):
        out = []
        for p in points:
            while len(out) >= 2 and cross(out[-2], out[-1], p) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    return field.ring_mask(half(pts) + half(pts[::-1]))


def extent(field, mask):
    """Reach along the axis (head), against it (back) and to both sides, metres from the ignition (99.5th percentile)."""
    a = math.radians(AXIS); ux, uy = math.sin(a), math.cos(a)
    X, Y = np.meshgrid(field.xs, field.ys)
    along = (X * ux + Y * uy)[mask]; across = (X * uy - Y * ux)[mask]          # across > 0: west of the axis
    cx, cy = X[mask].mean(), Y[mask].mean()
    return {'head': np.percentile(along, 99.5), 'back': -np.percentile(along, .5), 'west': np.percentile(across, 99.5), 'east': -np.percentile(across, .5),
            'centroid_bearing': math.degrees(math.atan2(cx, cy)) % 360}


def main():
    field = score.Field('palisades'); obs = field.observed(); ha = score.HA
    demo = json.loads((score.ROOT / 'static/demo/palisades/data.json').read_text(encoding='utf-8'))
    answers = {w: json.loads((score.HERE / f'claude_{w}.json').read_text(encoding='utf-8')) for w in ('station', 'hrrr')}

    def model(name, minutes):
        g = demo['models'][name]; arrival = np.full(field.nx * field.ny, 9999); arrival[np.array(g['i'])] = np.array(g['m'])
        return (arrival <= minutes).reshape(field.ny, field.nx)
    claude = lambda w, m: field.answer_mask(answers[w], m)[0]
    others = ('farsite_station', 'farsite_hrrr', 'ignis_base_station', 'ignis_base_hrrr', 'ignis_worst_station', 'ignis_worst_hrrr')

    print('1. The measuring stick')
    for m in MAPS:
        o = obs[m]['mask']; hull = hull_mask(field, o) & ~field.water
        print(f'   {m} min: mapped {o.sum() * ha:.0f} ha in {obs[m]["polygons"]} separate outlines; its convex hull on land {hull.sum() * ha:.0f} ha, '
              f'filled to {o.sum() / hull.sum():.0%}; built-up share of the mapped area {(o & field.urban).sum() / o.sum():.0%}')
    print('   each map lies inside the next:', ', '.join(f'{a}->{b} {(obs[a]["mask"] & obs[b]["mask"]).sum() / obs[a]["mask"].sum():.1%}' for a, b in zip((221, 287, 467), (287, 467, 1607))))
    grow = (obs[287]['mask'].sum() - obs[221]['mask'].sum()) * ha / (287 - 221)
    print(f'   growth between the first two maps: {grow:.1f} ha per minute; the 14:11 map was flown from about 13:40, so up to 30 minutes of growth ({30 * grow:.0f} ha) may be missing from it')
    for w in ('station', 'hrrr'):
        print(f'   sea inside Claude\'s polygons ({w}), removed before scoring:', ', '.join(f'{m} min {field.answer_mask(answers[w], m)[2]:.0f} ha' for m in MAPS))

    print('\n2. Area, coverage, overlap (ratio to mapped area / share of mapped area covered / Dice)')
    for m in MAPS:
        o = obs[m]['mask']
        print(f'   {m} min, mapped {o.sum() * ha:.0f} ha')
        for name, mask in [(f'claude_{w}', claude(w, m)) for w in ('station', 'hrrr')] + [(n, model(n, m)) for n in others]:
            s = score.measures(mask, o); print(f'      {name:22s}{s["model_ha"]:6d} ha  x{s["ratio"]:<5} cov {s["covered_share"]:<5} dice {s["dice"]}')

    print(f'\n3. Shape: reach from the ignition in metres, axis towards {AXIS} deg')
    for m in MAPS:
        print(f'   {m} min')
        for name, mask in [('mapped', obs[m]['mask'])] + [(f'claude_{w}', claude(w, m)) for w in ('station', 'hrrr')] + [(n, model(n, m)) for n in others]:
            e = extent(field, mask)
            print(f'      {name:22s} head {e["head"]:5.0f}  back {e["back"]:5.0f}  west side {e["west"]:5.0f}  east side {e["east"]:5.0f}  centroid at {e["centroid_bearing"]:3.0f} deg')

    print('\n4. Envelope against filling: Claude\'s land area against the convex hull of the mapped fire')
    for m in MAPS:
        o = obs[m]['mask']; hull = hull_mask(field, o) & ~field.water
        for w in ('station', 'hrrr'):
            c = claude(w, m); total = c.sum() / o.sum(); envelope = c.sum() / hull.sum(); fill = hull.sum() / o.sum()
            print(f'   {m} min {w:8s} x{total:.2f} = envelope x{envelope:.2f} times filling x{fill:.2f}; share of the miss (log scale): envelope {math.log(envelope) / math.log(total):.0%}, filling {math.log(fill) / math.log(total):.0%}')

    print('\n5. Where the extra area lies (forecast yes, mapped no), hectares')
    a = math.radians(AXIS); ux, uy = math.sin(a), math.cos(a)
    X, Y = np.meshgrid(field.xs, field.ys); along = X * ux + Y * uy; across = X * uy - Y * ux
    for m in MAPS:
        o = obs[m]['mask']; e = extent(field, o)
        for w in ('station', 'hrrr'):
            c = claude(w, m); extra = c & ~o
            beyond = extra & (along > e['head']); west = extra & ~beyond & (across > e['west']); east = extra & ~beyond & (across < -e['east'])
            inside = extra & ~beyond & ~west & ~east
            print(f'   {m} min {w:8s} extra {extra.sum() * ha:5.0f} | on built-up land {(extra & field.urban).sum() * ha:4.0f} ({(extra & field.urban).sum() / extra.sum():.0%}) | '
                  f'within the mapped fire\'s reach {inside.sum() * ha:4.0f} | west of it {west.sum() * ha:4.0f} | beyond its head {beyond.sum() * ha:4.0f} | east of it {east.sum() * ha:4.0f}')

    print('\n6. Built-up land against wildland: forecast area divided by mapped area')
    for m in MAPS:
        o = obs[m]['mask']
        line = f'   {m} min, mapped built-up {(o & field.urban).sum() * ha:.0f} ha, wildland {(o & ~field.urban).sum() * ha:.0f} ha:'
        for name, mask in [(f'claude_{w}', claude(w, m)) for w in ('station', 'hrrr')] + [(n, model(n, m)) for n in ('farsite_station', 'ignis_worst_hrrr')]:
            line += f'  {name} built-up x{(mask & field.urban).sum() / (o & field.urban).sum():.1f} wildland x{(mask & ~field.urban).sum() / (o & ~field.urban).sum():.2f};'
        print(line)

    print('\n7. What became of the extra area: share that later maps show as burnt')
    for m in MAPS:
        for w in ('station', 'hrrr'):
            extra = claude(w, m) & ~obs[m]['mask']
            later = ', '.join(f'by {n} min {(extra & obs[n]["mask"]).sum() / extra.sum():.0%}' for n in (287, 467, 1607) if n > m)
            print(f'   {m} min {w:8s} {later}')

    print('\n8. Time: when did the mapped fire reach the area Claude gave? (linear between maps)')
    series = [(m, obs[m]['mask'].sum() * ha) for m in (221, 287, 467, 1607)]
    for w in ('station', 'hrrr'):
        for m in MAPS:
            area = claude(w, m).sum() * ha
            for (t0, a0), (t1, a1) in zip(series, series[1:]):
                if a0 <= area <= a1:
                    t = t0 + (area - a0) / (a1 - a0) * (t1 - t0)
                    print(f'   {w:8s} Claude at {m} min: {area:.0f} ha; mapped fire reached that after about {t:.0f} min (x{t / m:.1f} later){" - between the evening and the next midday, not mapped in between" if t1 == 1607 else ""}')

    print('\n9. First hour: Claude 1 h', {w: round(next(p['area_ha'] for p in answers[w]['perimeters'] if p['hours'] == 1)) for w in answers}, 'ha; radio estimate of the crews at 53 min: about 200 acres (81 ha)')


def reach(field, mask):
    """Farthest burnt cell from the ignition (99.5th percentile, km) and the bearing of the burnt area's centre."""
    X, Y = np.meshgrid(field.xs, field.ys)
    if not mask.any():
        return 0.0, float('nan')
    return float(np.percentile(np.hypot(X[mask], Y[mask]), 99.5)) / 1000, math.degrees(math.atan2(X[mask].mean(), Y[mask].mean())) % 360


def test_fires():
    """Direction and distance of the test-fire forecasts against the mapped fires (all runs in runs/)."""
    print()
    print('10. Test fires: reach from the ignition in km and bearing of the burnt area, at the last map of the first 12 hours')
    for name in [n for n in score.cases.CASES['cases'] if n != 'palisades']:
        field = score.Field(name); obs = field.observed(); last = max(m for m in obs if m <= 720)
        d, b = reach(field, obs[last]['mask'])
        wind = score.cases.mean_wind_from(score.cases.hourly_weather(field.case, name, 'hrrr')[1:])
        print(f'   {name}, {last} min: mapped reach {d:.1f} km towards {b:.0f} deg; mean forecast wind blows towards {(wind + 180) % 360:.0f} deg')
        for path in sorted((score.HERE / 'runs').glob(f'*/{name}__*.json')):
            answer = json.loads(path.read_text(encoding='utf-8'))
            d, b = reach(field, field.answer_mask(answer, last)[0])
            print(f'      {answer["method"]:6s}{path.parent.name:9s} reach {d:.1f} km towards {b:.0f} deg; head stated towards {answer["head_direction_deg"]:.0f} deg')


if __name__ == '__main__':
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8')  # type: ignore[union-attr]
    main()
    test_fires()

"""The Claude forecast of the Palisades demo: the first blind run stays as it was, and the scoring is reproducible."""
import hashlib
import json
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'validation' / 'palisades'
DEMO = ROOT / 'static' / 'demo' / 'palisades'
sys.path.insert(0, str(FOLDER))

import cases  # noqa: E402
import forecast  # noqa: E402
import score  # noqa: E402

# git blob contents of the first blind run (3 December 2026, run 47221370826), line endings normalised
FIRST_BLIND = {
    'claude_inputs_station.json': '92a6fbf7ea799ca781d8addc9bd5c44503f2a717edd767e5ce3f1ce8760cec05',
    'claude_inputs_hrrr.json': '8b353f942bac277d6cb898071e1d2a272e202fc471502fc1566b7c78a029c3e1',
    'claude_station.json': 'f5084176f0ff7a5344454f0803daf5de3d328e32184cd08f1c59d57125f02dab',
    'claude_hrrr.json': 'a2fa999e7506f37f71cd4767da53e78875b003587e1ff5a270f23f20d4f19874',
}


def digest(path):
    return hashlib.sha256(path.read_bytes().replace(b'\r\n', b'\n')).hexdigest()


@pytest.mark.parametrize('name', sorted(FIRST_BLIND))
def test_first_blind_run_is_unchanged(name):
    assert digest(FOLDER / name) == FIRST_BLIND[name]


@pytest.mark.parametrize('weather', ['station', 'hrrr'])
def test_demo_shows_the_first_blind_answer_unchanged(weather):
    stored = json.loads((FOLDER / f'claude_{weather}.json').read_text(encoding='utf-8'))
    shown = json.loads((DEMO / f'claude_{weather}.json').read_text(encoding='utf-8'))
    shown.pop('score')
    assert shown == stored


def test_first_prompt_is_the_one_of_3_december():
    text = forecast.prompt_of('palisades', 'station', 'blind')
    assert text.startswith('System instructions (they replace any coding-assistant role for this task):\nYou are a wildland fire behaviour analyst. You receive the inputs available at the moment a fire starts')
    assert text.endswith('Predict perimeters at hours [1, 3.68, 4.78, 7.78, 12] after ignition.')
    assert 'grid' not in text


@pytest.fixture(scope='module')
def palisades():
    field = score.Field('palisades')
    return field, field.observed()


@pytest.mark.parametrize('weather', ['station', 'hrrr'])
def test_scoring_reproduces_the_published_figures(palisades, weather):
    field, observed = palisades
    published = json.loads((DEMO / f'claude_{weather}.json').read_text(encoding='utf-8'))['score']
    answer = json.loads((FOLDER / f'claude_{weather}.json').read_text(encoding='utf-8'))
    again = score.score_answer(field, observed, answer)
    for minutes, row in published.items():
        assert again[minutes]['model_ha'] == pytest.approx(row['model_ha'], abs=1)
        for key in ('ratio', 'covered_share', 'dice'):
            assert again[minutes][key] == pytest.approx(row[key], abs=.011)


def test_mapped_areas_match_the_reported_acres(palisades):
    _, observed = palisades
    for minutes, acres in ((221, 770), (287, 1308), (467, 2920)):
        assert observed[minutes]['mask'].sum() * score.HA == pytest.approx(acres * .404686, rel=.04)


def test_grid_answer_counts_cells_by_arrival_time(palisades):
    field, observed = palisades
    row, col = field.window['y1'] // cases.COARSE, -field.window['x0'] // cases.COARSE          # the ignition cell
    answer = {'cells': [[row, col, 0], [row + 1, col, 2.0], [row + 2, col, 9.0]]}
    mask, hours, _ = field.answer_mask(answer, 221)
    assert hours == 3.68 and mask.sum() * score.HA == pytest.approx(18, abs=.5)                # two cells of 9 ha, none on water
    assert mask[int((field.y1 - 15) // 30), int((-field.x0) // 30)]                             # the ignition itself is inside


def test_window_is_fixed_from_the_wind_not_from_the_fire():
    win = cases.window({}, 0)                                                                   # wind from the north: window shifted south
    assert win['x1'] - win['x0'] == cases.WINDOW and win['y1'] - win['y0'] == cases.WINDOW
    assert win['y1'] == pytest.approx(cases.WINDOW * cases.UPWIND_SHARE, abs=cases.COARSE)
    assert win['x0'] == pytest.approx(-cases.WINDOW / 2, abs=cases.COARSE)
    assert (-win['x0'] / cases.COARSE) % 1 == pytest.approx(.5)                                 # the ignition is the centre of a cell


def test_grid_answer_checks_flag_bad_cells():
    inputs = {'grid': {'rows': 60, 'cols': 60, 'cell_m': 300}, 'horizon_hours': 12, 'ignition': {'row': 16, 'col': 37}}
    result = {'cells': [[16, 37, 0], [17, 37, 1.5], [17, 37, 1.0], [99, 3, 2], [18, 37, 20], [18.5, 37, 1]], 'areas': [{'hours': 12, 'area_ha': 500}]}
    found, cells = forecast.grid_problems(result, inputs)
    assert cells == [[16, 37, 0.0], [17, 37, 1.0]]
    assert len(found) == 5 and any('outside the map' in f for f in found) and any('states 500 ha' in f for f in found)


def test_every_test_fire_has_inputs_for_both_prompts():
    for name, case in cases.CASES['cases'].items():
        for weather in case['weather']:
            for method in ('blind', 'grid'):
                assert (ROOT / forecast.inputs_path(name, weather, method)).exists(), (name, weather, method)
            grid = forecast.inputs_of(name, weather, 'grid')
            assert len(grid['fuel_grid']['rows']) == 60 and all(len(row.replace(' ', '')) == 63 for row in grid['fuel_grid']['rows'])
            assert all(len(row.split()) == 61 for row in grid['elevation_grid']['rows'])

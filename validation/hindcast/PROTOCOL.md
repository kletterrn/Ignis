# Hindcast evaluation protocol

Fixed on 3 December 2026, in a commit of its own, **before** any scenario
definition was changed in that round of work. The commit history is the
record: the protocol and the split come first, model changes after, the
control fires are added and run last. Changing this file after control fires
have been run makes their result a tuning result; say so if it happens.

## Roles

| Role | May be looked at fire by fire | May be used to choose a definition | Counts for the validation criteria in SPREAD_MODEL.md |
| --- | --- | --- | --- |
| `tuning` | yes | yes | no |
| `control` | only after the definitions are frozen | never | yes |

- The ten fires in `fires.json` on 3 December 2026 are **tuning** fires. Three
  were tuning fires from 1 December; the other seven were "test" fires until
  3 December 2026 (`previousRole: "test"`). They were looked at fire by fire
  when the error was diagnosed, so they can no longer be independent.
- **Control** fires are fires added after this protocol. A control fire is
  admitted on the same terms as any fire (day and clock time of the outbreak
  from a written source, at least one area report with a time, an EFFIS
  outline of the same event of broadly the same size) and **before** it has
  been run with any definition. Its inputs (weather, outline, detections,
  vegetation) are stored in `inputs/` like those of the tuning fires.
- Definitions are frozen in a named commit before the first control run. The
  control result is reported once, as it comes out, also where it is bad. A
  definition change after a control run turns that fire into a tuning fire.

## Inputs fixed by rule (apply to every fire, tuning and control)

1. **Start time.** The model starts at the earlier of the documented
   outbreak (alarm, first call or first report) and the first NASA FIRMS
   detection (MODIS or VIIRS S-NPP yearly country files) on or within 500 m of
   the scar in the 24 hours before it. A fire seen from space was burning
   before anyone reported it. Report times stay at their clock time; their
   time after the start changes accordingly. Both times are listed.
2. **Start place.** Documented where published; otherwise the upwind end of
   the burnable part of the scar for the mean wind of the first six hours
   (`upwindEnd` in `lib.cjs`), as before.
3. **Land cover of the fire year.** Today's OpenStreetMap shows scars as they
   are now. In Germany, where the CORINE Land Cover 2018 forest-type map (BKG,
   5 ha) marks forest and today's map marks heath, scrub or grassland, the cell
   counts as forest of the CORINE type for fires on or after 1 January 2018
   (CORINE 2018 shows the state before them). Outside Germany the map is not
   available and nothing changes.
4. **Vegetation state.** Where the model uses a satellite vegetation signal,
   the hindcast uses the composite that ended **before** the start day, never
   one that contains the fire.
5. **Weather.** Open-Meteo historical archive (reanalysis), hourly, as before.

## Measures (unchanged from the published criteria; not to be weakened)

- **Area of the base scenario** at each timed report: model / report.
  Criterion: at least two thirds of the timed reports of control fires within
  a factor of 2, bias factor (exponential of the mean log ratio, every fire
  weighted equally) between 0.5 and 2.
- **Outer bound**: share of dated satellite detections on the scar that the
  unfavourable scenario has reached by the overpass (within half a pixel), and
  share of reported areas it exceeds. Criterion: at least 90 % each, on
  control fires. The share in the first three hours is reported as well.
- **Fire count and fuel coverage**: at least 20 control fires with a documented
  start time **and start place**, covering pine, broadleaf, heath and grass.
- Secondary, for information: typical factor (exponential of the mean absolute
  log ratio), shape against the scar, per-fire tables.
- The **suppression reading** is reported in its own columns, with one fixed
  standard response written down before the run (see README.md). It is not
  part of any criterion; the criteria are about the unsuppressed scenarios.

## What a definition change must have

A physical reason and a published source, written in SPREAD_MODEL.md next to
the change, and the same form for every fire. No constant fitted per fire, no
change justified only by the score. Every change is reported with its effect
on each tuning fire, including the fires where it made things worse.

# Hindcast protocol, addendum for the collected fires

Fixed on 3 December 2026, in a commit of its own, **before** any collected fire
was researched or run. It adds an admission route for several hundred fires from
the US and European fire registers. It does not change [PROTOCOL.md](PROTOCOL.md):
that file is untouched, its roles, input rules and measures apply to every
collected fire, and the twelve control fires run on 3 December remain control
fires. The commit history is the record: this addendum, the selection rules and
the collection scripts come first, research results and admission decisions
after, model runs last.

## Definitions are frozen

The model definitions are those of `static/scenarios.js`, `firemodel.js`,
`spread.js`, `landcover.js` and `vegetation.js` on `main` at commit 2099d39
(unchanged since commit 1e76e1e, which changed no hindcast result, and frozen in
substance since bd4c24f). This work changes no definition. Every collected fire
is run once with them. A definition change after this run turns every collected
fire it was looked at into a tuning fire, as PROTOCOL.md says.

## Which fires are candidates

Fixed in `collect/candidates.py` and written to `collect/candidates.json`
before any research:

- **United States:** NIFC WFIGS Interagency Fire Perimeters. Wildfires discovered
  2020 to 2025, mapped perimeter of 250 to 20,000 acres, discovery time and
  point of origin present in the IRWIN record, point of origin within 2 km of the
  perimeter's bounding box, fuel group not "Nonburnable", not Alaska, Hawaii or
  Puerto Rico, discovery time not exactly local midnight.
- **Europe:** EFFIS burnt-area polygons of 100 to 8,000 ha, first detected 2017
  to 2025, in a country of the EU, EFTA or the UK, main land cover not farmland.
- **Order:** round-robin over fuel classes (and, in Europe, over countries within
  a class), larger scars first, US and Europe alternating 2:1; the first 2,400 are
  kept. Research works through them in this order. Nothing about weather, model
  results or press coverage enters the selection or the order.

## What a collected fire needs (admission, `collect/build.py`)

1. **Same event.** The sources found describe the fire of the register (place,
   date, size). For Europe the outbreak lies no more than 5 days before and no
   more than 12 hours after the first EFFIS detection.
2. **Documented outbreak time.** US: the discovery time in the IRWIN incident
   record (an official record; it stands in for the alarm time of PROTOCOL.md).
   Europe: the clock time of the alarm, first call or first report, quoted from a
   source.
3. **Mapped scar of the same event.** Europe: the EFFIS polygon the candidate was
   drawn from. US: the final WFIGS perimeter of the same IRWIN incident, which
   takes the place of the EFFIS outline that PROTOCOL.md asks for (EFFIS does not
   map North America; the IRWIN id makes the event the same by construction).
   The PROTOCOL.md condition "of broadly the same size" as the official area is
   not applied: for most collected fires no final official area was collected,
   and early reports are smaller than the final scar by nature.
4. **At least one timed area report** between 15 minutes and 48 hours after the
   documented outbreak, with publisher, date, URL and a verbatim quote.
5. **Start place.** US: the point of origin of the IRWIN record, counted as
   documented (its precision is not stated in the record). Europe: documented only
   where a source gives coordinates; otherwise inferred by PROTOCOL.md rule 2.

## Verified and unverified

The values are found by Claude (web search and web fetch, `collect/research.py`)
and checked by code, not by Claude: a value is **verified** when its quote, and
for times the quoted time text, occur on the page at the cited URL (as fetched
in the same research call, or downloaded again by the checker), and the figure
occurs in the quote. An admitted fire is **verified** when its outbreak time is
verified (the IRWIN record counts as verified) and at least one timed report is.
A verified fire uses only its verified reports. Unverified fires are run and
listed, and **count toward no criterion**.

## Roles

Decided at admission from the fire's id alone, before any run: **tuning** when
the first byte of SHA-256(id) is below 51 (one in five), **control** otherwise.
Tuning fires may be looked at fire by fire and used for future definition
choices; control fires may not. No collected fire is used for a definition
choice in this work.

## Measures

Unchanged from PROTOCOL.md, on verified control fires; the original twelve
control fires and the collected verified control fires together form the
control set. The breakdown by origin (by hand, US register, EFFIS) and by fuel
is reported as well, so that the original result stays visible. Only the
definitions as shipped are run on collected fires; the four generations of
definitions stay a comparison on the 22 fires researched by hand.

# Each change on its own, tuning fires

Generated 2026-12-03 by `node validation/hindcast/run.cjs --steps`; do not edit by hand. Every change is added to the one above it. Measures as in RESULTS.md; the tuning fires are not independent, so this shows what each change did, not how good the model is.

| Step | Base: typical factor | Base: bias | Base: within ×2 | Unfavourable: above report | Detections reached, base / unfavourable | First 3 h, base / unfavourable |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| 3 Dec as published: documented start, today's land cover, definitions of 3 Dec | 3 | 1.13 | 6 of 15 | 15 of 15 | 47 % / 79 % of 81 | 35 % / 72 % of 54 |
| + start at the first satellite detection where earlier (PROTOCOL.md rule 1) | 3.1 | 1.16 | 6 of 15 | 15 of 15 | 46 % / 78 % of 82 | 35 % / 71 % of 55 |
| + forest of the fire year from CORINE 2018 (rule 3) | 3 | 1.1 | 6 of 15 | 15 of 15 | 46 % / 78 % of 82 | 35 % / 71 % of 55 |
| + ditches and drains no longer barriers | 2.92 | 1.13 | 6 of 15 | 15 of 15 | 46 % / 78 % of 82 | 35 % / 71 % of 55 |
| + wetland as tall grass (fuel model 3) | 2.88 | 1.29 | 7 of 15 | 15 of 15 | 46 % / 78 % of 82 | 35 % / 71 % of 55 |
| + live fuel moisture and curing from satellite greenness (only drier than the fixed values) | 2.94 | 1.55 | 7 of 15 | 15 of 15 | 52 % / 81 % of 82 | 44 % / 75 % of 55 |
| + spotting from torching trees (unfavourable) = now | 2.94 | 1.55 | 7 of 15 | 15 of 15 | 52 % / 82 % of 82 | 44 % / 75 % of 55 |

Base model / report per fire and step:

- 3 Dec as published: documented start, today's land cover, definitions of 3 Dec: Treuenbrietzen ×0.51, Lübtheen ×1.57/×3.08, Beelitz ×0.99/×1.92, Lübtheen ×3.91, Falkenberg ×0.24, Deurnsche Peel ×0.75, Meinweg ×15.99, Wareham Forest ×0.28, Hohes Venn ×3.2/×0.34/×0.15, Bohemian Switzerland ×0.65/×2.53
- + start at the first satellite detection where earlier (PROTOCOL.md rule 1): Treuenbrietzen ×0.51, Lübtheen ×1.86/×3.12, Beelitz ×0.99/×1.92, Lübtheen ×3.91, Falkenberg ×0.24, Deurnsche Peel ×0.75, Meinweg ×15.99, Wareham Forest ×0.28, Hohes Venn ×3.2/×0.34/×0.15, Bohemian Switzerland ×0.6/×3.67
- + forest of the fire year from CORINE 2018 (rule 3): Treuenbrietzen ×0.51, Lübtheen ×1.86/×3.05, Beelitz ×0.89/×1.75, Lübtheen ×3.72, Falkenberg ×0.23, Deurnsche Peel ×0.75, Meinweg ×11.99, Wareham Forest ×0.28, Hohes Venn ×3.2/×0.34/×0.15, Bohemian Switzerland ×0.6/×3.67
- + ditches and drains no longer barriers: Treuenbrietzen ×0.51, Lübtheen ×1.86/×3.05, Beelitz ×0.89/×1.75, Lübtheen ×3.72, Falkenberg ×0.23, Deurnsche Peel ×0.75, Meinweg ×11.99, Wareham Forest ×0.28, Hohes Venn ×3.2/×0.36/×0.3, Bohemian Switzerland ×0.6/×3.67
- + wetland as tall grass (fuel model 3): Treuenbrietzen ×0.51, Lübtheen ×1.86/×3.05, Beelitz ×0.89/×1.75, Lübtheen ×3.68, Falkenberg ×0.23, Deurnsche Peel ×0.75, Meinweg ×11.99, Wareham Forest ×0.28, Hohes Venn ×4/×2.91/×1.66, Bohemian Switzerland ×0.6/×3.67
- + live fuel moisture and curing from satellite greenness (only drier than the fixed values): Treuenbrietzen ×0.62, Lübtheen ×1.99/×3.46, Beelitz ×1.04/×1.91, Lübtheen ×5.3, Falkenberg ×0.32, Deurnsche Peel ×0.91, Meinweg ×19.5, Wareham Forest ×0.29, Hohes Venn ×4/×2.91/×1.66, Bohemian Switzerland ×0.6/×3.7
- + spotting from torching trees (unfavourable) = now: Treuenbrietzen ×0.62, Lübtheen ×1.99/×3.46, Beelitz ×1.04/×1.91, Lübtheen ×5.3, Falkenberg ×0.32, Deurnsche Peel ×0.91, Meinweg ×19.5, Wareham Forest ×0.29, Hohes Venn ×4/×2.91/×1.66, Bohemian Switzerland ×0.6/×3.7

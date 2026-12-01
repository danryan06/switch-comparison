# Review step 0: baseline

Base: `main` at edb83ab.

## What changed

No code or data changes. Adds `REVIEW-PROGRESS.md` with the baseline results on main, so later
failures can be told apart from pre-existing ones, and this `pr/` folder for the review PR descriptions.

## Checks

- `npm test`: 40 pass, 0 fail.
- `npm run validate`: 0 errors, 45 warnings (35 PoE budget over port capacity, 10 switchingGbps not published).
- `npm run build`: passes.

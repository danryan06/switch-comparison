# Agent guide: switchcomparison.com

Open-source, vendor-neutral switch comparison and closet sizer. Data lives in `data/` (see `data/schema.json` and the "How the data is modeled" section of README.md); `src/` holds the page and sizer, and `npm run build` assembles `dist/`. CONTRIBUTING.md covers sourcing.

## Ground rules (all three comparison sites)

These apply to any agent working here (Claude Code, Cursor, others), on every task.

**Pull requests**
- Work on a branch and open a **draft** PR. Never push to `main` and never merge. Dan reviews and merges every PR himself, even when CI is green.
- Run the repo's checks (below) before opening or updating a PR, and say in the PR what you ran.
- For anything visible on the site, include screenshots in the PR at desktop and phone widths.

**Data files**
- Save JSON as **UTF-8**: write "é", "°", "×", "—" as themselves, never as `\u00e9`-style escapes. Keep the file's existing indentation, key order and trailing newline, so a PR's diff shows only the entries that changed. In Python use `json.dump(..., ensure_ascii=False, indent=2)` plus a final newline; in Node, `JSON.stringify(data, null, 2) + '\n'`. CI fails on escaped characters (`check-json-utf8`).
- Change data only from **vendor sources**: datasheets, installation guides, antenna guides, the vendor's own product pages, and regulator databases (FCC, ISED). Record the source on the entry. Not distributor listings or forums.
- If a document doesn't state a value, leave it `null` and list it in the PR. Never infer a value from a photo, a similar model, or what "should" be true.
- Large or multi-step data jobs: write a worklist of the gaps and the document you'll use for each, push it, and stop for review before filling.

**Writing**
- No em dashes (—) in text you write for the site, PRs or docs. Use a comma, colon, parentheses or a new sentence.
- Plain, specific language; say what changed and why.

**Search**
- `search-core.js` (the plain-language search engine) is the same file on apcomparison.com, switchcomparison.com and antennacomparison.com. Change it in all three in matching PRs, keep the copies byte-identical, and bump `SEARCH_CORE_VERSION` when behavior changes. Site-specific phrases live in each site's own rules file.

## This repo

- **Checks:** `npm run validate`, `npm test` (includes check-json-utf8) and `npm run build`. `dist/` is build output; don't edit it by hand.
- Data changes go in `data/`; keep `data/index.json` in step when adding a family.
- Search: `src/search-core.js` (shared) and `src/search-switch.js` (switch phrases), inlined into the page at build time; neither may import anything.

# Review summary

The switch-comparison review fixes, steps 0 to 8. Each step is its own branch, stacked on the one before, so they can
be reviewed and merged in order. Each branch has a PR description in `pr/<n>-<slug>.md`. Nothing has been pushed, and
main is untouched (still edb83ab).

## Branches, in order

| # | Branch | Base | Commit | What changed |
|---|---|---|---|---|
| 0 | review/0-baseline | main (edb83ab) | 94277f2 | Recorded the baseline test, validate and build results in REVIEW-PROGRESS.md. No code or data changes. |
| 1 | review/1-aruba-optics-url | review/0-baseline | 6e7736d | The HPE Aruba `opticsMatrixUrl` was `https://hpe.com/networking/support (Aruba Switch Transceiver Guide)`, used directly as an href. It now points to HPE's AOS-S and AOS-CX Transceiver Guide on arubanetworking.hpe.com. Source `url`, `opticsMatrixUrl`, lifecycle `announcementUrl` and image `source_page_url` must now all be valid https URLs with no spaces, or validation fails. Tests added. |
| 2 | review/2-meter-sources | review/1-aruba-optics-url | 15a1ded | Meter re-cited to docs.meter.com/hardware/switches/s1, s2, s3 and ms12 (the 12-port SFP page), with "customer-provided" removed. S2 and S3 buffers are now 3 Mb (they were stored as 3 MB, 8x too high); S1 stays 3 MB, and a verify note records the mismatch between the pages. Confirmed S2 has no PoE. MAC table is now 32K as stated. Power summaries now match the pages. The 12-port switching capacity was derived, so it is now null. Its unstated mounting was removed. |
| 3 | review/3-enforce-schema | review/2-meter-sources | f229fc6 | New zero-dependency `checkSchema()` enforces data/schema.json: required properties, types (integer vs number), enums, patterns and numeric/length constraints. A schema keyword it does not support throws. Hand checks that duplicated the schema were removed, and the build now enforces the schema too. No existing data failed. |
| 4 | review/4-juniper-vc-ports | review/3-enforce-schema | f17d120 | `stacking.frontPanel` (boolean) is replaced by `stacking.reservedPorts` `{ count, speedGbps }` or null, with a model override `stackReservedPorts`. Values are from the Juniper HCT: EX4100 4x 25G, EX4100-F 4x 10G, EX4100-H 4x 10G, and 2x 10G on the 12MP. The sizer subtracts the actual reserved ports at their actual speed. Aruba is unchanged (2 per member). |
| 5 | review/5-stack-tiers | review/4-juniper-vc-ports | 01b1818 | With stacking checked, the main results list only one-stack plans within maxMembers. Two collapsed groups below hold the rest: "Needs more than one stack" (with the topology, e.g. "2 stacks (8 + 1)") and "Can't stack: separate switches". Unchecked behavior is unchanged (verified identical to main on five closets). README updated. |
| 6 | review/6-image-domains | review/5-stack-tiers | 2ee6773 | An image sourced from another vendor's domain is now an error, not a warning, as CONTRIBUTING requires. No existing image fails, and none was changed or deleted. |
| 7 | review/7-multigroup-poe | review/6-image-domains | c8cbb62 | Regression test (node:test `todo`, an expected failure): two groups of one 60 W device on 90 W switches. A UI note now explains the conservative PoE assumption. A greedy placement fix is proposed in the PR description but not implemented. |
| 8 | review/8-wrap-up | review/7-multigroup-poe | 87653e7, 7bafb30 | This summary, then Dan's decisions on the Extreme image host and the Meter spec text. |
| 9 | review/9-meter-switching | review/8-wrap-up | a671a03 | Superseded by step 11. Approved by Dan at the time. S1/S2/S3 `switchingGbps` set to null: none of the docs.meter.com pages states it, and the old values were the port totals x 2. |
| 10 | review/10-poe-placement | review/9-meter-switching | db6883b | Approved by Dan. Port-aware PoE placement (`placePoe()`): the busiest-switch load is now computed by placing the devices, never above the old bound, identical for a single group. The step 7 regression test now passes (no longer todo). Result cards show the per-switch placement, and the PoE note is shortened. |
| 11 | review/11-meter-overview | review/10-poe-placement | b353def | Decided with Dan. His paste of the meter.com overview states S1/S2/S3 switching capacity (420/540/420), so step 9 is reversed and they are cited to the overview. Unstated rack mounting, routing, licensing and stacking claims removed or reworded. PSU, fan and redundancy booleans are null ("Not stated"); the schema allows it. |
| 12 | review/12-stack-ports | review/11-meter-overview | 8e2d7d5 | Decided with Dan. Verified stack port reservations: EX3400 2x 40G, EX4400 2x 100G, EX4000 2x 10G (Juniper HCT; the 8P keeps the old rule); Extreme 4120 2x 100G, 4220 and 5320 2x 10G (Extreme datasheets); ICX 7550 2x 40G or 2x 100G by model (CommScope-hosted datasheet). New per-model `stackMaxMembers`, set to 1 on the six non-X ICX 8100 models. EX2300 and ICX 8200 unchanged (no fixed count stated). |
| 13 | review/13-icx7550-source | review/12-stack-ports | (this commit) | Approved by Dan. ICX 7550 re-cited from a reseller copy (purdi.com) to the CommScope-hosted datasheet PA-115092.7-EN and re-audited: 24ZP and 24F switching and forwarding corrected, two-supply PoE budgets corrected to the lower stated figures (flagged where the table layout is ambiguous), new model ICX7550-24XZP, buffer flagged (number missing in the vendor datasheet), MAC and route scale as stated. 469 models. |

## Test results compared with the step 0 baseline

| | Baseline (main) | After step 8 |
|---|---|---|
| `npm test` | 40 tests, 40 pass, 0 fail | 83 tests, 83 pass, 0 fail, 0 todo (step 8: 65 pass and 1 todo; the todo passes after step 10) |
| `npm run validate` | 0 errors, 45 warnings | 0 errors, 46 warnings |
| `npm run build` | passes | passes |

The one new warning is `12-Port SFP (m12): switchingGbps not published (null)`, which is expected: neither its spec page
nor the meter.com overview states a switching capacity, and the old 240 was derived (step 2). The other 45 are the same as the baseline: 35 PoE budgets
over port capacity and 10 switchingGbps nulls. No new warning types.

Test count by step: 40, 42 (step 1), 45 (2), 51 (3), 56 (4), 63 (5), 64 (6), 66 (7), 66 (8), 67 (9), 73 (10), 75 (11), 79 (12), 83 (13). Models: 468 until step 13, then 469.

## Findings that were wrong or partly wrong

None of the eight findings were wrong. Nuances:

- Step 3: the gaps were real (forwardingMpps, integer port counts and integer-or-null maxMembers were not enforced),
  but no existing data broke the schema once it was enforced, so there were no data fixes to list.
- Step 4: the problem was wider than Juniper. `frontPanel: true` was set on 23 families (Extreme, RUCKUS, all Juniper
  EX stacks, and Aruba), and all of them lost 2 uplinks per member, at any speed.
- Step 6: the rule was not enforced, but no image actually broke it.

## Skipped or not verifiable from here

- Step 1: HPE's techdocs host returns HTTP 403 to automated fetches. The new Aruba transceiver guide URL was confirmed
  through search results (title and URL), not by loading the page. Please click it once.
- Step 2: www.meter.com could not be read in this session, so values that appear only on the Meter overview or blog
  were not re-checked: S1/S2/S3 switching capacity (now flagged with `verify`), rack mounting on S-series, the
  routing and licensing text, and stacking notes. I added docs.meter.com and www.meter.com to the repo's cloud
  environment allowlist.
- Step 4: the EX4100 multigig models (24MP, 48MP) are not in the Juniper HCT. They take the family value (4x 25G),
  which matches the family's existing datasheet note. Juniper's documentation pages now redirect to
  networkingdocs.hpe.com, which this environment cannot reach.

## Needs your OK

1. **Step 2, Meter values from the overview.** Resolved in step 11 with Dan's paste of the overview page.
2. **Step 4, other front-panel families.** Resolved in step 12. EX2300 and ICX 8200 keep the generic rule because their
   documents state no fixed stack port count; EX4000-8P keeps it too, flagged.
3. **Step 6, resolved.** Extreme images on `extr-p-001.sitecorecontenthub.cloud` (Extreme's tenant on Sitecore's
   platform): Dan confirmed this counts as Extreme's domain. No change needed.
4. **Step 7, the multi-group PoE fix.** Resolved: approved by Dan and built in step 10.
5. **New in step 12: ICX 7550 primary source.** Resolved in step 13 (approved by Dan).

## Manual follow-up for Dan

- **Branch protection on main** is a GitHub repository setting, not something a branch can change. Set it under
  Settings, Branches (or Rules): require a pull request before merging, and require status checks to pass, selecting
  the `build` job from `.github/workflows/pages.yml`, which runs `npm run validate` and `npm test` on every PR.
- Merge the review branches in order (0 to 13). Each is stacked on the previous one, so open each PR against the branch
  before it, or merge them into main one at a time.
- The environment allowlist now also includes docs.meter.com and www.meter.com. Remove them in the environment settings
  if you would rather not keep them.

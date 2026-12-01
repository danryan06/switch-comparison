# Review progress

Checkpoint file for the switch-comparison review fixes. Each step lives on its own branch,
stacked on the previous step's branch. Resume at the first step not marked DONE.

| Step | Status | Branch | Base | Summary |
|---|---|---|---|---|
| 0 Baseline | DONE | review/0-baseline | main (edb83ab) | Recorded npm test, validate and build results on main |
| 1 HPE Aruba optics matrix URL | DONE | review/1-aruba-optics-url | review/0-baseline | Aruba opticsMatrixUrl now the HPE techdocs transceiver guide; all data URLs must be valid https with no spaces (validator + tests) |
| 2 Meter sources | DONE (overview values resolved in step 11) | review/2-meter-sources | review/1-aruba-optics-url | Meter re-cited to docs.meter.com s1/s2/s3/ms12; S2/S3 buffer 3 Mb; 12-port switching null; overview-only switching capacity flagged |
| 3 Enforce the JSON Schema | DONE | review/3-enforce-schema | review/2-meter-sources | Zero-dependency checkSchema() enforces data/schema.json (types incl. integer, required, enum, constraints); duplicated hand checks removed; no data fixes needed |
| 4 Juniper Virtual Chassis port accounting | DONE (other families resolved in step 12) | review/4-juniper-vc-ports | review/3-enforce-schema | frontPanel replaced by reservedPorts {count, speedGbps}; EX4100 4x25G, EX4100-F 4x10G, EX4100-H 4x10G (12MP 2x10G) per Juniper HCT; sizer subtracts at actual speed |
| 5 Stack limits, three-tier results | DONE | review/5-stack-tiers | review/4-juniper-vc-ports | With stacking on: main = one stack within maxMembers; collapsed 'Needs more than one stack' (with topology) and 'Can't stack: separate switches' groups; unchecked unchanged |
| 6 Vendor image domains | DONE | review/6-image-domains | review/5-stack-tiers | Image source on another vendor's domain is now an error; no existing image fails, none changed |
| 7 Multi-group PoE | DONE (fix built in step 10) | review/7-multigroup-poe | review/6-image-domains | Regression test (todo, expected failure) for 2 groups x 1 x 60 W on 90 W switches; UI note on conservative PoE; greedy placement fix proposed in PR, not implemented |
| 8 Wrap-up | DONE | review/8-wrap-up | review/7-multigroup-poe | REVIEW-SUMMARY.md: branches, results vs baseline, unverifiable items, needs-your-OK list, branch protection note |
| 9 Meter switching capacity | DONE (superseded by step 11) | review/9-meter-switching | review/8-wrap-up | Approved by Dan: S1/S2/S3 switchingGbps set to null (not stated on docs.meter.com; old values were port totals x 2) |
| 10 Port-aware PoE placement | DONE | review/10-poe-placement | review/9-meter-switching | Approved by Dan: placePoe() places devices per switch within its ports; never above the old bound, identical for one group; regression test passes; cards show per-switch placement |
| 11 Meter overview and not-stated values | DONE | review/11-meter-overview | review/10-poe-placement | Dan pasted the meter.com overview: S1/S2/S3 switching capacity is stated (reverses step 9); unstated mounting, routing, licensing and stacking claims removed; PSU/fan/redundancy booleans null = not stated |
| 12 Stack port reservations | DONE | review/12-stack-ports | review/11-meter-overview | EX3400 2x40G, EX4400 2x100G, EX4000 2x10G (8P kept), Extreme 4120 2x100G, 4220/5320 2x10G, ICX7550 2x40G/2x100G, ICX8100 non-X stackMaxMembers 1; EX2300/ICX8200 unchanged |
| 13 ICX 7550 source and audit | DONE | review/13-icx7550-source | review/12-stack-ports | Re-cited to CommScope-hosted PA-115092.7-EN (reseller copy removed); 24ZP/24F switching fixed, two-PSU PoE budgets corrected (lower figures, flagged where the table is ambiguous), ICX7550-24XZP added, buffer flagged, MAC/route text as stated |

## Step 0 baseline (main at edb83ab, Node v22.23.5)

- `npm test`: 40 tests in 11 suites, 40 pass, 0 fail, 0 skipped, 0 todo.
- `npm run validate`: 84 families, 468 models, 10 accessory catalogs (288 parts), 0 errors, 45 warnings.
  - 35 warnings: a PoE budget exceeds port capacity (ports x per-port max). Expected per CONTRIBUTING.
  - 10 warnings: switchingGbps not published (null).
  - No other warning types: no unreferenced sources, no undeclared properties, no image domain warnings.
  - Accessory images: 151 SKUs with an image (82 files), 132 missing.
- `npm run build`: passes, "Built dist/index.html with 84 families, 468 models, 10 accessory catalogs (45 warnings)."

Any later failure or new warning type is new, not pre-existing.

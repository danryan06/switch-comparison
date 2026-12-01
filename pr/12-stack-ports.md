# Review step 12: verified stack port reservations, and per-model stack limits

Base branch: `review/11-meter-overview`. Decided with Dan ("needs your OK" item 2, options A to D as recommended).

## What changed, by family

`stacking.reservedPorts` was `{ "count": 2, "speedGbps": null }` (the generic rule kept from step 4) on all of these.

| Family | New value | Evidence |
|---|---|---|
| Juniper EX3400 | `{ 2, 40 }` | Juniper HCT, https://apps.juniper.net/hct/product/EX3400/hwspecs: Virtual Chassis Port Count 2, Port Type QSFP+ (all 7 models) |
| Juniper EX4400 | `{ 2, 100 }` | HCT EX4400 (11 models) and EX4400-24X (4 models): Port Count 2, Port Type QSFP28 |
| Juniper EX4000 | `{ 2, 10 }` | HCT EX4000: Port Count 2, Port Type SFP+ on 9 of 10 models |
| EX4000-8P | model override `{ 2, null }` (old rule) | HCT lists Port Count "-" for the 8P but "Count of Devices in Virtual Chassis 6". It was already flagged for `stacking`; the verifyNote now cites the HCT too |
| Extreme 4120 | `{ 2, 100 }` | 4000 Series datasheet (source `e4000`): "4120 models support 200Gb stacking via two built-in QSFP28 ports"; "*Operate at 100Gb as uplinks; 50Gb as stacking ports". The uplink set counts them as 100G, so 100 is the speed they come out of |
| Extreme 4220 | `{ 2, 10 }` | same datasheet: "4220 models support 40Gb stacking via two built-in SFP+ uplink ports" |
| Extreme 5320 | `{ 2, 10 }` | 5320 datasheet (source `e5320`): "8 x 1/10Gb SFP+ ports (includes 2 x Stacking ports @10Gb)" |
| RUCKUS ICX 7550 | `{ 2, 40 }`; ZP and F models override `{ 2, 100 }` | RUCKUS ICX 7550 datasheet PA-115092.7-EN, CommScope-hosted (new source `icx7550cs`): "2-port 40 Gbps Uplink/Stack QSFP+" on the 24, 48, 24P, 48P; "2-port(s) 40/100 Gbps Uplink/Stack QSFP28" on the 24ZP, 48ZP, 24F, 48F |
| RUCKUS ICX 8100 | non-X models: new `stackMaxMembers: 1` | ICX 8100 datasheet (source `icx8100`) comparison table: "Stacking 4*", footnote "* SFP+, 10Gbps speed available on -X SKUs only"; the family note already said only -X SKUs stack. The -X models keep the generic reservation: the datasheet gives no stack port count |

Unchanged, as agreed:
- **EX2300:** the HCT lists no VC ports; the note says it stacks over its 10G uplinks without saying how many.
- **ICX 8200:** the datasheet says "Up to 2x 10 GbE SFP+", "Up to 2x 25 GbE SFP28" or "Up to 4x 25 GbE SFP28". That is a maximum, not a fixed reservation.
- **EX4650 and ICX 7850:** no uplink set, so the setting has no effect.
- **Aruba:** kept as in step 4.

Each family's stacking note now quotes its evidence, and the new HCT pages and the CommScope ICX 7550 datasheet are in
`data/sources.json` (retrieved 2026-12-01) and the families' `additionalSources`.

## Schema and code

- New optional model field `stackMaxMembers` (integer >= 1 or null) overrides the family `stacking.maxMembers`.
- `buildModel()` gives each SKU `smax` (the model override, else the family value). The sizer's tiering, the Browse
  stacking column and filter, and the detail view use `smax`. So non-X ICX 8100s show "Not stackable" and land in
  "Can't stack: separate switches" when stacking is on.
- README: the stacking paragraph mentions `stackMaxMembers`.

## New finding (needs your OK)

The ICX 7550 family's primary source `icx7550` points to https://www.purdi.com/wp-content/uploads/2020/11/RUCKUS-ICX-7550-Switch-Data-Sheet.pdf,
which is a reseller's copy. That breaks the vendor-hosted rule. This step only adds the CommScope-hosted copy for the
stacking values. Moving the family's primary source to it means re-auditing every ICX 7550 value against revision
PA-115092.7, because the reseller copy is likely an older revision.

## Tests

Real catalog: EX3400, EX4400 (including 24X), EX4000 and the 8P exception; Extreme 4120 and 5320 uplink counts when
stacked; ICX 7550 40G vs 100G models; ICX 8100 non-X in `separate` and -X a fit. The three-tier test now checks the
per-model limit.

## Checks

- `npm test`: 79 tests, 79 pass, 0 fail.
- `npm run validate`: 0 errors, 46 warnings (same as step 11).
- `npm run build`: passes. Checked in a headless browser: ICX8100-48P shows "Stacking: Not stackable",
  ICX8100-48P-X shows "ICX stacking, up to 4 members", no script errors.

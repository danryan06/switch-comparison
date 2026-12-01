# Review step 4: explicit stack reserved ports (Juniper Virtual Chassis)

Base branch: `review/3-enforce-schema`.

## Finding (verified)

`src/sizer.js` on main:

```js
/* Uplinks at or above the requested speed across u switches, using the best uplink option.
   Front-panel stacking (Aruba VSF) uses two uplink ports per member. */
...
  if (model.FAM[s.fam].stack.fp && req.stack && u > 1) { vsf = 2 * u; total = Math.max(0, total - vsf); }
```

`stack.fp` is the family boolean `stacking.frontPanel`. It is `true` on 23 families: every Aruba CX family that
stacks, Extreme 4120/4220/5320, Juniper EX2300/3400/4000/4100/4100-F/4100-H/4400/4650, and RUCKUS ICX
7550/7850/8100/8200. So every one of them lost exactly 2 uplinks per member, at any speed, and every note said "VSF".

Confirmed against Juniper's own hardware documentation (Juniper Pathfinder Hardware Compatibility Tool, "High
Availability" table, rows "Virtual Chassis Port Count" and "Virtual Chassis Port Type"):

| Juniper page | Models listed | VC Port Count | VC Port Type |
|---|---|---|---|
| https://apps.juniper.net/hct/product/EX4100/hwspecs | EX4100-24P, -24T, -24T-DC, -48P, -48T, -48T-AFI, -48T-DC | 4 (all) | SFP28 (all) |
| https://apps.juniper.net/hct/product/EX4100-F/hwspecs | EX4100-F-12P, -12T, -24P, -24T, -48P, -48T | 4 (all) | SFP+ (all) |
| https://apps.juniper.net/hct/product/EX4100-H-12MP/hwspecs | EX4100-H-12MP and -DC | 2 | SFP+ |
| https://apps.juniper.net/hct/product/EX4100-H-24MP/hwspecs | EX4100-H-24MP and -DC | 4 | SFP+ |
| https://apps.juniper.net/hct/product/EX4100-H-24F/hwspecs | EX4100-H-24F and -DC | 4 | SFP+ |

So the review is right: EX4100 and EX4100-F reserve 4 per member, the 24-port EX4100-H reserves 4, the 12-port
EX4100-H reserves 2. With the old rule an EX4100-24MP stack at 10G kept 6 uplinks per member instead of 4.

Caveats on sourcing: the HCT has no page for the multigigabit EX4100-24MP and EX4100-48MP. They inherit the family value
(4x 25G), which matches the family's existing datasheet note ("Stacks over the 4x 25G SFP28 front ports, which default
to Virtual Chassis") and Juniper's Virtual Chassis configuration guide, which says the default VCPs on the EX4100 and
EX4100 multigigabit models are the four 25-Gbps front ports. I could see that guide only as a search result: Juniper's
documentation pages now redirect to networkingdocs.hpe.com, which this environment cannot reach, so the HCT pages are
the cited source.

## What changed

- Schema: `stacking.frontPanel` (boolean) is replaced by required `stacking.reservedPorts`, defined in
  `$defs/reservedPorts` as `null` or `{ "count": integer >= 1, "speedGbps": number > 0 or null }`. A model can override
  it with `stackReservedPorts` (same shape). `null` means the stack uses dedicated ports that are not uplinks.
  `speedGbps: null` means the stack takes the uplinks themselves at whatever speed is requested (the old behavior).
- Data, every family migrated:
  - `frontPanel: false` (61 families) to `reservedPorts: null`. No behavior change.
  - EX4100: `{ "count": 4, "speedGbps": 25 }`. EX4100-F: `{ "count": 4, "speedGbps": 10 }`.
    EX4100-H: `{ "count": 4, "speedGbps": 10 }`, with `stackReservedPorts: { "count": 2, "speedGbps": 10 }` on
    EX4100-H-12MP and EX4100-H-12MP-DC. Stacking notes updated, and the five HCT pages added to `data/sources.json`
    (retrieved 2026-12-01) and to each family's `additionalSources`.
  - Aruba (a4100i, a6100, a6200f, a6200m, a6300f, a6300l, a6300m, a6300m2): `{ "count": 2, "speedGbps": null }`, which
    is exactly the old behavior.
  - Every other family that had `frontPanel: true` also gets `{ "count": 2, "speedGbps": null }`, so its sizing is
    unchanged. See "Needs your OK" below.
- Sizer (`src/sizer.js`): new exported `stackReserved(rp, option, upS)`. `uplinkAvail()` now subtracts, per member, the
  reserved ports at their actual speed from the uplink option: they come out of the uplink group of that speed, and
  cost nothing when that speed is below the requested uplink speed (those ports were not counted). The best option is
  chosen after the reservation. Returned `vsf` is renamed `stk`, with `stkSpeed`. The result note now names the
  family's own stack technology and speed, for example "Virtual Chassis stacking uses 8 uplink ports (25G),
  leaving 8"; Aruba's note is unchanged ("VSF stacking uses 4 uplink ports, leaving 4").
- Tests: the "front-panel stacking uses two uplinks per member" test is replaced by real-catalog tests for EX4100
  (4x 25G; 0 left when 25G uplinks are requested), EX4100-F (24-port and 12-port), and EX4100-H 12-port (2) vs 24-port
  (4) vs 24F (4), plus `stackReserved` unit cases, an Aruba-style VSF test showing the old behavior is kept, and a
  dedicated-port (`null`) test.
- README: the stacking paragraph describes `reservedPorts` and `stackReservedPorts`.

## Needs your OK (not changed, follow-up)

These families had `frontPanel: true`. They keep the old 2-per-member behavior because I did not verify them against
vendor documents in this step, but their own stacking notes suggest the old rule may be wrong for some:

- EX4000: note says "2x 10G SFP+ front ports that default to Virtual Chassis"; uplink set `jex4000` lists them as a
  separate 2x 10G group, so `{ 2, 10 }` is likely right.
- EX4400: note says "2x 100G ports (rear panel; front on the 24X) that default to Virtual Chassis"; uplink set
  `jex4400` lists them as "2x 100G VC/uplink ports", so `{ 2, 100 }` is likely.
- EX3400: note says it stacks over "the two 40G QSFP+ ports by default", so `{ 2, 40 }` is likely.
- EX2300, EX4650, Extreme 4120/4220/5320, RUCKUS ICX 7550/7850/8100/8200: the counts and speeds vary (ICX 7850 "up to
  8x 40/100G QSFP28 as stack ports"; ICX 8100 only -X SKUs stack). EX4650 and ICX 7850 have no uplink set, so the
  rule has no effect on them today.

## Checks

- `npm test`: 56 pass, 0 fail.
- `npm run validate`: 0 errors, 46 warnings (same as step 3).
- `npm run build`: passes.

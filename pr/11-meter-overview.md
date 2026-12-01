# Review step 11: Meter overview check and "not stated" values

Base branch: `review/10-poe-placement`. Decided with Dan ("needs your OK" item 1). **This step reverses step 9.**

## Finding

Dan pasted the www.meter.com/hardware/switches overview page, which this environment could not read. It states:

```
Meter S3  420Gbps Switching capacity  6× 25Gbps SFP28  6× 10Gbps SFP+
Meter S1  420Gbps Switching capacity  6× 25Gbps SFP28  24× 2.5GbE (RJ45) with PoE++  720W Power budget
Meter S2  540Gbps Switching capacity  6× 25Gbps SFP28  48× 2.5GbE (RJ45)
... Network Operating System
```

So S1/S2/S3 switching capacity is stated by Meter, and step 9 (which set them to null as derived) was wrong. The overview
says nothing about rack mounting, routing on the switch, licensing or Network as a Service, stacking, or field-replaceable
or redundant supplies and fans. Neither do the spec pages.

## What changed

- Switching capacity restored: S1 420, S2 540, S3 420 Gbps, cited to `meter-switches` (the overview, retitled
  "Meter Switches: S-Series overview (switching capacity)", retrieved 2026-12-01). The verifyNotes say where it comes
  from; no flag, since the vendor states it. The 12-port stays null (not on its page or the overview).
- Removed `mounting: ["rack"]` from S-Series and S3 (not stated; the 12-port lost it in step 2).
- Text reworded to what Meter states:
  - Stacking notes: "No stacking listed on the spec page(s)", plus "Managed through the Meter Network Operating System
    (meter.com switches overview)" on S-Series and S3. The S3 line "Typical designs pair S3 as a small site core with
    S1/S2 access" is removed.
  - Routing: "Layer 2 ... No routing features are listed on the spec page(s)". The claim that routing and firewalling
    live on Meter gateways is removed. S3 keeps its `routing` verify flag (still an open question).
  - Licensing: "Not stated on the Meter spec pages or the meter.com switches overview" (12-port: "Not stated on the
    Meter spec page"). The Network as a Service text is removed.
- `psuFieldReplaceable`, `fansFieldReplaceable` and `power.redundancy.supported` are `null` on all three Meter families.
  The schema now allows `["boolean", "null"]` for those three fields, meaning "not stated". The detail view shows
  "Not stated" for fans and redundant power; the Browse "Redundant power" filter matches neither Yes nor No for them.
- Removed source `meter-s-series` (the MeterUp blog post): after this change no value relies on it, and it could not be
  read to confirm anything.
- README notes the `null` convention. Tests: Meter switching capacities and sources, the Meter not-stated values, and
  the schema accepting true, false or null (and rejecting a string) for those booleans.

## Checks

- `npm test`: 75 tests, 75 pass, 0 fail.
- `npm run validate`: 0 errors, 46 warnings (step 10: 49; the three S1/S2/S3 switchingGbps warnings from step 9 are gone).
- `npm run build`: passes. Checked the S1 detail view in a headless browser: "Redundant power supplies: Not stated. No
  redundant supply listed", fans "Not stated", no script errors.

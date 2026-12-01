# Review step 2: Meter sources re-cited to docs.meter.com

Base branch: `review/1-aruba-optics-url`.

## Findings (verified)

`data/sources.json` before this change (all four pointed at the same overview URL):

```json
"meter-s1":   { "title": "Meter S1 24-Port PoE++ mGig Switch specifications (customer-provided excerpt; cross-checked with meter.com/hardware/switches)", "url": "https://www.meter.com/hardware/switches" }
"meter-s2":   { "title": "Meter S2 48-Port mGig Switch specifications (customer-provided excerpt; ...)", "url": "https://www.meter.com/hardware/switches" }
"meter-s3":   { "title": "Meter S3 Core Switch specifications (6x SFP28 + 6x SFP+; customer-provided excerpt; ...)", "url": "https://www.meter.com/hardware/switches" }
"meter-12sfp":{ "title": "Meter 12-Port SFP/SFP+ Switch specifications (customer-provided excerpt)", "url": "https://www.meter.com/hardware/switches" }
```

Buffers before: `ms.json` `"buffer": "3 MB"` with verifyNote "S2 lists 3M bits on the same generation sheet (treated as 3 MB)";
`ms3.json` `"buffer": "3 MB"` with "Buffer listed as 3M bits on the sheet; treated as 3 MB to match S1". Confirmed against the pages:

- S1 (https://docs.meter.com/hardware/switches/s1): "Packet buffer memory 3MB"
- S2 (https://docs.meter.com/hardware/switches/s2): "Packet buffer memory 3M bits"
- S3 (https://docs.meter.com/hardware/switches/s3): "Packet buffer memory 3M bits"

So S2 and S3 were stored 8x too high. The 12-port SFP page is https://docs.meter.com/hardware/switches/ms12
(linked from the docs sidebar as "Meter 12-Port SFP/SFP+ Switch").

"customer-provided" appeared only in `data/sources.json`; there is no source-policy exception for it anywhere in
CONTRIBUTING, the README, or the validator, so nothing else needed removing.

## What changed

Sources (`data/sources.json`), all retrieved 2026-12-01:

| key | new URL | title |
|---|---|---|
| meter-s1 | https://docs.meter.com/hardware/switches/s1 | Meter S1: 24-Port PoE++ mGig Switch, Specifications |
| meter-s2 | https://docs.meter.com/hardware/switches/s2 | Meter S2: 48-Port mGig Switch, Specifications |
| meter-s3 | https://docs.meter.com/hardware/switches/s3 | Meter S3: 12-Port Core Switch, Specifications |
| meter-12sfp | https://docs.meter.com/hardware/switches/ms12 | Meter 12-Port SFP/SFP+ Switch, Specifications |

Families:

- `ms` (S-Series): primary `source` is now `meter-s1` (was the `meter-switches` overview); `meter-s2`, `meter-switches`,
  `meter-s-series` stay as `additionalSources`. `ms3` (S3 Core): primary `source` is now `meter-s3`.
- Buffer: S1 stays `3 MB` (family value). S2 gets a model override `"buffer": "3 Mb"`. S3 family buffer is `3 Mb`.
  The verifyNotes on `ms` and `ms3` now describe the S1 "3MB" vs S2/S3 "3M bits" inconsistency between the pages.
- `macTable`: `32,000` to `32K` on all three families (pages: "MAC table Size 32K" on S1, "Unicast MAC address 32K" on S2,
  S3 and 12-port). 32K is not necessarily 32,000, so the value is now stored as stated.
- Power summaries rewritten to what the pages state. The old text "Single fixed internal AC PSU" is not on any page.
  - S1: "Power 950W / Input voltage: 100-240V / Input frequency: 50-60Hz / Input current: 10A maximum at 115V/60Hz ..."
  - S2 and S3: "Input voltage: 100-240V / ... Input current: 1.7A maximum at 115V/60Hz and 0.8A maximum at 230V/50Hz"
  - 12-port: "AC input 100-240 VAC, 50/60Hz / Internal universal power supply 12V/5A (Total = 60W)"
- 12-port SFP: `switchingGbps` 240 to `null`. The page states no switching capacity, and 240 is exactly 12 x 10G x 2,
  so it was derived. This adds one expected "switchingGbps not published (null)" warning (46 vs baseline 45).
- 12-port SFP: removed `mounting: ["rack", "desktop"]`. The page does not state mounting; the existing verifyNote
  already questioned rack-mount availability, and it now says mounting is not stated.
- S2 confirmed not modeled as PoE: `accessPorts` `poeWatts: 0`, `poeBudgets: []`. The S2 page lists no PoE standard
  (its network standards stop at 802.3by, while S1 adds "IEEE 802.3bt Type 3 (Class 6) for PoE++"), no per-port watts
  and no PoE budget. The S2 note now says "No PoE listed on the spec page" instead of "(non-PoE)".
- Notes: "~18 dBA" to "18dBA" (as stated); S1 note adds the stated "720 W power budget"; S3 note "1U full width"
  (derived) replaced with the stated dimensions "440 x 340 x 44 mm".
- Tests: S1/S2/S3 buffer values, S2 has no PoE, and no Meter source is "customer-provided" or off Meter's domains.

## Re-checked and unchanged (matches the pages)

| Value | Stored | Page says |
|---|---|---|
| S1 access ports | 24x 2.5G, 60W | "24x 2.5GbE (2.5G/1G/100M/10M) RJ-45", "Up to 60W per port" |
| S1 PoE budget | 720 W, "Internal (950W PSU)" | "720 W power budget", "Power 950W" |
| S1/S2 uplinks (`y6`) | 6x 1/10/25G SFP28 | "6x 25G (1G/10G/25G) SFP28" |
| S2 access ports | 48x 2.5G | "48x 2.5GbE (2.5G/1G/100M/10M) RJ-45" |
| S3 ports | 6x 25G SFP + 6x 10G SFP | "6x 25G SFP28", "6x 10G SFP+" |
| 12-port ports | 12x 10G SFP | "12x 1/10G SFP/SFP+ ports" |
| 12-port buffer | 16 Mbit | "16M bits" |
| VLANs (routing summaries) | up to 4096 / 4K | "Up to 4096" (S1-S3), "4K" (12-port) |
| Operating temp | 0-45 C (S-series, S3), 0-50 C (12-port) | "0 ~ 45°C", "0 ~ 50°C" |
| MTBF | 305k / 688k / 1M hours | same |
| Acoustics | S3 silent | "Silent" |

## Not re-checked (needs your OK or a later pass)

These values are not on the docs.meter.com spec pages. They came from the www.meter.com switches overview and blog
(`meter-switches`, `meter-s-series`), which stay as additional sources:

- `switchingGbps` for S1 (420), S2 (540) and S3 (420). Each equals the port total x 2, so they may be derived rather
  than stated. Now flagged: `switchingGbps` is in `verify` on `ms` and `ms3`, and the verifyNote says where it comes from.
- `mounting: ["rack"]` on `ms` and `ms3`, `stacking` notes (cloud managed, no hardware stacking), the routing summaries
  saying routing and firewalling live on Meter gateways, and the `licensing` text (Meter Network as a Service).
- Booleans the schema requires but the pages do not state: `psuFieldReplaceable`, `fansFieldReplaceable`,
  `power.redundancy.supported` (all `false`). The summaries now say these are not stated.

I added `docs.meter.com` and `www.meter.com` to this repo's cloud environment allowlist to read the pages. The four
docs.meter.com pages were read in full. A fetch of www.meter.com was refused in this session, so the overview values
above were not re-read; if the overview states them, cite it in the verifyNote and clear the flag, and if not, set
`switchingGbps` to null.

## Checks

- `npm test`: 45 pass, 0 fail (3 new tests).
- `npm run validate`: 0 errors, 46 warnings (baseline 45; the new one is `12-Port SFP (m12): switchingGbps not published (null)`).
- `npm run build`: passes.

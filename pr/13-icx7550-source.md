# Review step 13: RUCKUS ICX 7550 re-cited to the vendor-hosted datasheet and re-audited

Base branch: `review/12-stack-ports`. Approved by Dan (new item from step 12).

## Finding (verified)

`data/sources.json` before:

```json
"icx7550": { "title": "RUCKUS ICX 7550 Switch Data Sheet", "url": "https://www.purdi.com/wp-content/uploads/2020/11/RUCKUS-ICX-7550-Switch-Data-Sheet.pdf" }
```

purdi.com is a reseller. CONTRIBUTING: "Cite the vendor's own English-language document hosted on the vendor's domain.
Third-party-hosted ... documents may be used only as secondary sources, and values that appear only there must carry a
`verify` flag." RUCKUS hosts the current datasheet, revision PA-115092.7-EN, at
https://webresources.commscope.com/download/assets/RUCKUS+ICX+7550+Switch+Data+Sheet/98801de43bd511f0ba74ea1fa90d937b
(the host the dataset already uses for RUCKUS optics). Every ICX 7550 value was checked against it.

## Changes (vendor datasheet wording quoted)

| Value | Before | After | Datasheet |
|---|---|---|---|
| Family source | `icx7550` (purdi.com) | `icx7550cs` (CommScope); `icx7550` removed | |
| ICX7550-24ZP switching / forwarding | 700 Gbps / 521 Mpps | 900 / 669 | spec table: "900 Gbps", "669 Mpps" |
| ICX7550-24F switching / forwarding | 880 / 655 | 1080 / 803 | "1080 Gbps", "803 Mpps" |
| 24P, 48P two-supply PoE | 2000 W (180-240V), 1666 W (100-180V) | 1900 W, 1624 W | "PoE power budget (AC) (two AC power supplies) 1624 W (100-180V) 1900 W (180-240V)" |
| 24ZP two-supply PoE | 2000 W, 1666 W | 1900 W, 1630 W, both `verify` | table cell spanning 24ZP/24XZP: "1630 W", "1908 W"; model list: "up to 1900W PoE budget". Lower figure kept per CONTRIBUTING |
| 48ZP two-supply PoE | 2000 W, 1666 W | 1858 W, 1526 W, both `verify` | 48ZP column: "1526 W", "1858 W"; model list: "up to 1900W" |
| One-supply PoE (all PoE models) | 1000 W (180-240V) | unchanged | RPS22: "Up to 1000W (@180-240V) PoE budget (1900W with 2 power supplies)" |
| New model **ICX7550-24XZP** | not in the dataset | 24x 100M/1/2.5/5/10G 802.3bt 90W, `c2` uplinks, 2x 100G stack ports, 1080 Gbps / 803 Mpps, budgets as 24ZP | spec table column "7550-24XZP"; ordering "ICX7550-24XZP 24-port 100/1000 Mbps/2,5/5/10 Gbps 802.3bt POE++, 2x40/100Gbps QSFP+ dual-mode uplink/stacking ports" |
| Packet buffer | 8 MB | 8 MB, now `verify` on the family | datasheet prints "Packet Buffer Size · MB" with the number missing; 8 MB exists only in the reseller copy |
| MAC table | "16,000 to 114,000 depending on TCAM profile (32,000 default profile 3)" | "16,000 (profile 1), 114,000 (profile 2), 32,000 (profile 3)" | as stated; "default" is not stated |
| Route scale | "up to 97,280 IPv4 / 8,192 IPv6 (profile 1)" | all three profiles for IPv4 and IPv6 | "IPV4: 97280 (profile1), 8192 (profile2), 21504 (profile 3) / IPV6: 8192 (profile1), 2048 (profile2), 17408 (profile 3)" |
| MACsec | "... (ICX 7650/7550 4X10GF)" | adds "in slot 3, with ICX-MACSEC-LIC" | "* MACsec is available only on 4 X 10GF modules installed in slot 3"; "ICX-MACSEC-LIC" |
| Family note | "MCT not supported on ICX 7550. Optional uplink modules: 1X100GQ, 2X40GQ, 4X10GF" | MCT claim removed (not in the vendor datasheet); module list adds 4X25GF and which models take the 1X100GQ and 4X25GF | "Only available for -24ZP, -24XZP, -48ZP, -24F, 48F models" |
| 48ZP note | "lists 802.3bt on all 48 ports" | also records the model list's "24-PoE port 802.3bt" | spec table "802.3bt (90W) ports 48" |

Re-checked and unchanged: access ports and speeds on all 8 existing models, 30 W on 24P/48P, 90 W on 24ZP/48ZP,
`q2` (2x 40G QSFP+) and `c2` (2x 40/100G QSFP28) uplinks, 1000 W single-supply budget, switching and forwarding for
24, 48, 24P, 48P, 48ZP, 48F, stacking (12 members, 960 Gbps / 2.4 Tbps, 2 stack ports from step 12), routing tiers and
the ICX7550-PREM-LIC license, licensing text (-E2 bundles: "2x ... power supplies and 3x fans"), power and redundancy
("2 redundant hot swappable load sharing power supplies", "3 hot-swap fans (N+1 redundancy)"), operating temperature
0 to 45 C, rack mounting (ICX-RMK-4POST-TL).

Not modeled (unchanged): the optional uplink modules add 4x 10/25G or 2x 40G or 1x 100G uplinks. The `q2` and `c2`
uplink sets list only the fixed QSFP ports, as before.

## Checks

- `npm test`: 83 tests, 83 pass, 0 fail (4 new ICX 7550 tests).
- `npm run validate`: 84 families, **469 models** (was 468), 0 errors, 46 warnings (same count; the ICX 7550
  "budget exceeds port capacity" warnings show the new 1900/1624 W figures).
- `npm run build`: passes. README coverage count updated to 469 models.

# Review step 1: HPE Aruba optics matrix URL, and URL validation

Base branch: `review/0-baseline` (stacked on main at edb83ab).

## Finding (verified)

`data/accessories/hpe-aruba.json` line 4:

```json
"opticsMatrixUrl": "https://hpe.com/networking/support (Aruba Switch Transceiver Guide)",
```

`src/index.html` uses the value directly as an href (line 1251, and line 1254 for the all-vendors list):

```js
$("#accHead").innerHTML=`...<a href="${esc(a.opticsMatrixUrl)}" target="_blank" rel="noopener">Full optics matrix</a>...`;
const links=catalogs.map(a=>`<a href="${esc(a.opticsMatrixUrl)}" ...>${esc(a.vendor)}</a>`).join(" · ");
```

So the link pointed at `https://hpe.com/networking/support%20(Aruba%20Switch%20Transceiver%20Guide)`.
The validator only checked that the field was present (`if (!a.opticsMatrixUrl) errors.push(...)`).
No other URL in the data was malformed (checked every source `url`, `opticsMatrixUrl` and `announcementUrl`).

## What changed

- `opticsMatrixUrl` is now `https://arubanetworking.hpe.com/techdocs/Switches/xcvrs/xcvr_guide/Content/home.htm`,
  HPE's "AOS-S and AOS-CX Transceiver Guide" on HPE's own techdocs site (the same host the dataset already
  cites for the AOS-CX PoE guide, source `aospoe`). HPE publishes the guide as a living web edition at this
  path, so the link stays on the current edition rather than pinning one PDF.
- New exported `isHttpsUrl()` in `scripts/lib.mjs`: the value must be a string with no whitespace, parse with
  `new URL()`, use `https:`, and have a host. It is now an error when any of these fail:
  - an accessory catalog's `opticsMatrixUrl`
  - a source's `url` in `data/sources.json`
  - a family or model `lifecycle.announcementUrl`
  - an accessory image's `source_page_url` (it already had to start with `https://`)
- `data/schema.json`: `opticsMatrixUrl` and `announcementUrl` gain `"pattern": "^https://\\S+$"`.
- Tests: an invalid `opticsMatrixUrl` (the old Aruba value, an `http://` URL, plain text, and a bare `https://`)
  and an invalid source `url` and `announcementUrl`.
- `data/index.json` `updated` and the README coverage date bumped to 2026-12-01 because data changed;
  README notes the URL rule.

## Sources

- HPE Aruba Networking, AOS-S and AOS-CX Transceiver Guide:
  https://arubanetworking.hpe.com/techdocs/Switches/xcvrs/xcvr_guide/Content/home.htm
  The search index lists this page with the title "AOS-S and AOS-CX Transceiver Guide"; its sections cover
  QSFP-DD, QSFP28, QSFP+, SFP56, SFP28, SFP+ and SFP modules.

Caveat: HPE's techdocs host returns HTTP 403 to automated fetches from this environment, so I confirmed the page
through search results (title and URL) rather than by loading it. Please click the link once before merging.

## Checks

- `npm test`: 42 pass, 0 fail (baseline 40; 2 new tests).
- `npm run validate`: 0 errors, 45 warnings (same as baseline).
- `npm run build`: passes.

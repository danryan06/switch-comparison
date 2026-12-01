# Review step 6: vendor image domains are an error

Base branch: `review/5-stack-tiers`.

## Finding (verified)

`scripts/lib.mjs`, `validateAccessoryImages()`, on main:

```js
if (!hostAllowed(h, allowed)) errors.push(`${where}: source_page_url host "${h}" is not a vendor domain from data/sources.json or an opticsMatrixUrl`);
else if (c && !hostAllowed(h, vendorHosts.get(e.vendor) || new Set())) warnings.push(`${where}: source_page_url host "${h}" is not one this vendor's catalog or families cite`);
```

`allowed` is the union of every vendor's hosts, so a Cisco image sourced from arista.com passed with only a warning.
CONTRIBUTING.md, "Accessory images", requires: "**Vendor sources only.** Use the vendor's own product page, datasheet,
ordering guide, install guide or optics matrix, on the vendor's domain ... Never use another vendor's photo".

## What changed

- That warning is now an error: "source_page_url host "www.arista.com" is not one of Cisco's own domains (from its
  catalog's source and opticsMatrixUrl, and its families' sources)". The vendor's own domains are built exactly as
  before (catalog source, `opticsMatrixUrl`, and the sources of families in the same vendor folder).
- Test: an image re-pointed at another vendor's domain is an error.
- README: the accessory image paragraph says the source must be on the same vendor's own domain.

## Existing images

None fail. All 151 image entries already use their own vendor's domains:

| Vendor | Host | Images |
|---|---|---|
| Arista | www.arista.com | 16 |
| Cisco | www.cisco.com | 26 |
| Cisco Meraki | documentation.meraki.com | 18 |
| Cisco Nexus | www.cisco.com | 43 |
| Extreme Networks | documentation.extremenetworks.com | 6 |
| Extreme Networks | extr-p-001.sitecorecontenthub.cloud | 6 |
| HPE Aruba | arubanetworking.hpe.com | 24 |
| Ubiquiti | techspecs.ui.com | 12 |

No image was changed or deleted, so this step does not need your OK.

One thing for you to judge: `extr-p-001.sitecorecontenthub.cloud` is Extreme's tenant on Sitecore Content Hub, a
third-party content platform. It passes because an Extreme source in `data/sources.json` is hosted there, and
CONTRIBUTING counts "official docs and CDN subdomains", but the registrable domain is Sitecore's, not Extreme's.

## Checks

- `npm test`: 64 pass, 0 fail.
- `npm run validate`: 0 errors, 46 warnings (same as step 5).
- `npm run build`: passes.

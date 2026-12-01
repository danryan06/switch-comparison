# Switch Comparison

A vendor-neutral site for comparing campus and aggregation Ethernet switches. Every number comes from the vendor's own datasheet. Browse the full catalog, put models side by side, and optionally size a wiring closet against PoE and port demand.

Live site: [switchcomparison.com](https://switchcomparison.com/)

Coverage as of the 2026-12-01 data update: **84 families, 469 models** (31 past end of sale) across Cisco Catalyst (9200 through 9500, including 9350), Cisco Nexus 9200 and 9300, Cisco Meraki MS (including MS130R and MS450), HPE Aruba CX (6000 through 8360, plus 4100i), Arista (710P through 722XPM), Extreme Networks (4120 through 5720), Juniper EX (2300 through 5200), RUCKUS ICX (7550 through 8200), Ubiquiti UniFi, Fortinet FortiSwitch (including Rugged), and Meter. The About the data page (footer link) always shows the current counts. That spans copper and fiber access, high-speed fabric ports on aggregation SKUs, and compact, desktop, and rugged form factors.

## What it does

- **Browse.** Filter and sort every model by vendor, role (access vs aggregation), ports, PoE, lifecycle, environment, and more. Show or hide columns, sort any visible column, and tick up to four rows to compare. Export the visible table as CSV.
- **Compare.** Up to four models side by side, with differing cells highlighted. Faceplates show access, fabric, and modular uplink layouts. Export the table as CSV, print it for a design doc, or share a permalink that restores the selection.
- **Size a closet.** Optional helper: describe endpoints (APs, phones, cameras) plus copper, fiber, and uplink needs. Models that fit are sized with the fewest switches and the smallest PSU configuration; models that do not list why. When a design needs several switches, the sizer places the powered devices across them (heaviest first, onto the least-loaded switch with a suitable free port) and sizes the supply for the busiest switch; each result shows that per-switch placement. It never sizes above the conservative bound of ceil(qty / switches) of every group on one switch, and for a single device group the two are identical. Families with `role: "aggregation"` stay in Browse and Compare but drop out of the sizer, along with any pure-fabric SKU that has no `accessPorts`. With "Stack the switches as one logical unit" checked (the default), the main results list only plans that work as one stack within the family's member limit. Two collapsed groups below them, never ranked with the real fits, hold the rest, each with its reason: **Needs more than one stack** (a stackable family that needs more members than its limit, shown with the topology, for example "2 stacks (8 + 1)") and **Can't stack: separate switches** (families with `maxMembers: 1` that need more than one switch). Families managed as a fabric with no member limit (`maxMembers: null`, such as FortiLink) stay in the main results with a note. Unchecked, every plan is ranked together as before. Share a permalink that restores the demand inputs.
- **Accessories.** Per-vendor shortlist of SR/LR (and related) transceivers, DACs/AOCs, and stacking cables, deep-linked at `#accessories/<vendor>`, with a link out to each vendor's full optics matrix. Parts with a vendor image show an icon beside the SKU that opens the image, what it shows, and its vendor source.

A **Needs checking** page (footer link) collects values that disagree inside a datasheet or had to be derived, until someone confirms them.

## Repository layout

```
data/
  index.json                 list of family and accessory files to load, plus the data date
  sources.json               vendor datasheets, keyed by id
  uplinks.json               fixed uplink sets and network module options
  schema.json                JSON Schema for family and accessory files
  families/<vendor>/<id>.json  one file per product family
  accessories/<vendor>.json  per-vendor optics, DAC/AOC, and stacking shortlist
  accessory-images.json      vendor image (or reason there is none) for every accessory SKU
  accessory-images.schema.json  JSON Schema for the image manifest
src/index.html               the app, with placeholders where the sizer and data are inlined
src/sizer.js                 closet sizer and data model (ES module, inlined into the page at build)
src/assets/                  copied into dist/ as-is
  images/accessories/<vendor>/  vendor product images (see LICENSE)
  fonts/                     self-hosted Barlow and Barlow Condensed (SIL OFL 1.1)
scripts/
  lib.mjs                    loads data/ and holds the validation rules
  validate.mjs               checks the data (runs in CI on every PR)
  build.mjs                  validates, then writes dist/index.html and dist/data/
test/                        node:test suites for the sizer, the validator, and the build
docs/review-2026-12.md       record of the December 2026 data and sizer review (PRs #26 to #39)
.github/workflows/pages.yml  validate on PRs, build and deploy to GitHub Pages on main
.github/dependabot.yml       keeps the workflow's GitHub Actions current
```

The app is a single HTML file with the switch and accessory data inlined, so it works without a backend. Fonts and accessory images are served beside it, and the accessory image manifest is fetched only when the Accessories view opens. The raw data is also published at `/data/`, including `/data/all.json` and `/data/accessory-images.json`, so others can consume it. Permalinks encode Compare and Size state in the URL hash, and Accessories at `#accessories/<vendor>`, so there is no backend.

## Building locally

Requires Node 22 or newer. There are no dependencies to install. Useful when editing data or the UI:

```
npm run validate   # check the data
npm test           # run the sizer, validator and build tests (built-in node:test, no dependencies)
npm run build      # write dist/
npm run preview    # build and serve dist/ on http://localhost:8080
```

Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md). The easiest path is a GitHub issue ([correct a value](https://github.com/danryan06/switch-comparison/issues/new?template=correction.yml) or [request an addition](https://github.com/danryan06/switch-comparison/issues/new?template=add-request.yml)); pull requests that edit the JSON are welcome too. Every value must trace to a vendor datasheet.

## How the data is modeled

A few decisions matter more than the rest, because they are where vendors describe the same thing differently.

**Role separates access from aggregation.** Each family is `access` (the default) or `aggregation`. Aggregation covers distribution and core fabric lines such as Catalyst 9500, Aruba CX 8100/8325/8360, EX4650, and Meraki MS450. Browse defaults to access models; set Role to Aggregation or Any when you want the fabric SKUs.

**PoE budget belongs to a power supply configuration, not a model.** A Catalyst 9300-48UXM delivers anywhere from 490W to 2,880W depending on which supplies are installed. Each model lists every configuration its datasheet gives, and the sizer picks the smallest one that covers the load.

**Ports are grouped by capability.** Access ports (`accessPorts`) are groups of identical ports at or below 25G, each with a speed and a per-port PoE maximum. That handles mixed models like the C9300-48UXM (12x 10G plus 36x 2.5G) and partial-PoE models like the FS-148F-POE. Ports at 40G and above sit in `fabricPorts` (for example C9500-32C with 32x 100G). Integrated high-speed ports use `fabricPorts` with no `uplinks` key; optional network modules use `uplinks` instead (for example C9500-16X). The closet sizer only counts `accessPorts`.

**Uplink sets list every way a model can be equipped.** Each entry in `data/uplinks.json` has one option per configuration. On a modular set (`"modular": true`), an option marked `"base": true` is the switch's built-in uplinks with no module; the sizer uses it whenever it already covers the requested uplinks, and only names a module ("Uplink module required") when one is actually needed. For example, an EX4400 asked for two 100G uplinks uses its two built-in 100G ports, and an ICX 7550-48ZP asked for three takes the 1X100GQ module.

**Copper and fiber ports are kept apart.** Each access port group has a `media` of `rj45` (the default) or `sfp`. Powered devices and data ports can only land on copper; fiber demand can only land on SFP access ports. Fabric ports use `sfp`, `qsfp` (default), or `qsfp-dd` and never carry PoE.

**Form factor matters for small sites.** Models are `1RU` (the default), `1.2RU`, `2RU`, `Compact`, or `Desktop`, with a `fanless` flag. Switches that can run on PoE from upstream (Catalyst 9200CX-12T and -8PT, FS-108F) describe it in `poweredBy`.

**Stacking is not one thing.** Cisco StackWise stacks over dedicated rear ports. Front-panel stacks take ports out of the uplinks, and `stacking.reservedPorts` says how many each member gives up and at what speed: Aruba VSF takes two of the uplinks (`{ "count": 2, "speedGbps": null }`), an EX4100 reserves its four 25G SFP28 Virtual Chassis ports (`{ "count": 4, "speedGbps": 25 }`), and a model that differs from its family overrides it with `stackReservedPorts` (the 12-port EX4100-H reserves two). When switches are stacked, the sizer removes those ports from the uplinks of that speed; reserved ports slower than the requested uplink speed cost nothing. Stacks over dedicated rear ports use `null`. Fortinet has no hardware stack; a FortiGate manages switches as a fabric over FortiLink, so `maxMembers` is `null`. Switches that cannot stack at all use `maxMembers: 1`; a model that cannot stack in an otherwise stackable family sets `stackMaxMembers: 1` (the non-X ICX 8100 models). Two-switch HA pairs (StackWise Virtual, VSX, MLAG, MCLAG) are not stacks: they go in the separate optional `mlag` field, and families that only pair (not stack) use `maxMembers: 1` in `stacking`.

**Model values can override the family.** When one model differs from its family (a different datasheet, route scale, MAC table, or buffer), set that field on the model.

**Route scale is stored as stated.** Cisco, HPE, and Fortinet each count routes differently. The text is kept verbatim rather than converted to a number that would imply they are comparable.

**Routing tiers.** Every family is `l2` (no routing on the switch), `ospf` (routed access, no BGP), or `full` (BGP available). Licensing needed to unlock routing is described in the family's `licensing` field.

**End-of-sale models stay, but stay out of the way.** A `lifecycle` block records `status` (`current`, `endOfSale`, or `endOfSupport`), the end-of-sale and end-of-support dates, a link to the vendor's EOL notice, and any `replacement` the vendor names. No block means current. The sizer hides anything past end of sale unless you tick "Include end-of-sale models", Browse defaults to current only, and replacements are shown as links to the successor model or family.

**Rugged deployments are described, not inferred.** `ruggedized` marks a model built for harsh environments, with `operatingTempC`, `ipRating`, and `mounting` (`rack`, `desktop`, `wall`, `din`) giving the specifics. Like the other fields, a family value is the default and a model can override it. Browse and the sizer can filter to rugged models only.

## Validation

`npm run validate` enforces `data/schema.json` directly: every required property, type (including integer versus number, so a port count of 23.5 fails), enum, pattern, and numeric or length constraint is an error. The schema is the single source of truth for allowed values; `scripts/lib.mjs` has a small built-in checker (no dependencies) and throws if the schema uses a keyword it does not enforce. On top of the schema it checks what a schema cannot express: references to sources, uplink sets and family ids, duplicate SKUs, PoE ports versus budgets, SFP ports without PoE, lifecycle dates and cross-field rules.

## Verification flags

Some values disagree between two places in the same datasheet, or had to be derived. These carry `verify: true` on a PoE budget, or a `verify` list plus a `verifyNote` on a model or family, and they show as an orange dot in Browse and are listed on the Needs checking page until someone confirms them. Flags that describe a limit of the schema rather than missing data also carry `modelingLimitation: true`; they are listed under Known modeling limitations, without an orange dot or a place in the open count. See CONTRIBUTING.md for the review workflow.

The validator also warns when a PoE budget exceeds what the ports could physically draw (port count times per-port maximum). That is expected wherever a vendor states what the supplies make available rather than what the ports can draw (for example Cisco lists 740W with two supplies on 24-port Catalyst 9200 models, while its own footnote caps them at 720W); the sizer uses the lower figure. Switching capacity the datasheet does not publish is stored as `null` and warned about the same way. Likewise `psuFieldReplaceable`, `fansFieldReplaceable` and `power.redundancy.supported` are `null` when the vendor does not state them, and the site shows "Not stated".

Every URL in the data (source `url`, a catalog's `opticsMatrixUrl`, a lifecycle `announcementUrl`, and image `source_page_url`) must be a single valid https URL with no spaces, because the page uses it directly as a link; anything else is an error.

It also warns about housekeeping: sources or uplink sets that nothing references, sources with no `retrieved` date, a data date in `data/index.json` older than the newest source `retrieved` date, and properties that `data/schema.json` does not declare (a warning, so a new field gets documented in the schema).

For accessory images it checks that every catalog SKU appears exactly once in `data/accessory-images.json` (with an image or a reason), that each image's SKU exists in its vendor's catalog, that each file exists and is under 300 KB, and that each source is an https link on that same vendor's own domain, taken from its catalog's `source` and `opticsMatrixUrl` or its families' sources (an image sourced from another vendor's domain is an error). The sourcing rules are in CONTRIBUTING.md.

## License

The code and data are MIT licensed. Vendor product images in `src/assets/images/accessories/` remain the property of their owners and are not covered by that license, and the bundled fonts are under the SIL Open Font License. See LICENSE.

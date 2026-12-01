# Review step 3: enforce data/schema.json in the validator

Base branch: `review/2-meter-sources`.

## Finding (verified)

On main, `scripts/lib.mjs` read the schema only to list declared property names:

```js
if (data.schema) {
  const S = data.schema, props = d => new Set(Object.keys(d?.properties || {}));
  const famP = props(S), modP = props(S.$defs.model), ...
  for (const [k, n] of undeclared) warnings.push(`${k}: property not declared in data/schema.json ...`);
}
```

Everything else was hand-written and drifted from the schema:

- `forwardingMpps` is in the model's `"required": ["sku", "accessPorts", "poeBudgets", "switchingGbps", "forwardingMpps"]`
  but nothing checked it.
- Port counts are `{ "type": "integer", "minimum": 1 }` in the schema, but the code only checked
  `if (!(p.count > 0))`, so 23.5 passed.
- `maxMembers` is `{ "type": ["integer", "null"] }`, but the code checked
  `if (f.stacking?.maxMembers !== null && !(f.stacking?.maxMembers > 0))`, so 2.5 and the string "8" passed.
- Required family fields `stacking.tech`, `stacking.frontPanel`, `stacking.note`, `routing.bgp`, `routing.summary`,
  `macsec`, `buffer`, `power.summary`, `power.psuFieldReplaceable`, `fansFieldReplaceable` were never checked.
- `build.mjs` never set `data.schema`, so even the undeclared-property check skipped the build.
- Enums were duplicated as constants in `lib.mjs` (`SPEEDS`, `MEDIA`, `FORMS`, `ACC_FORMS`, ...), a second source of truth.

## What changed

- New exported `checkSchema(schema, value)` in `scripts/lib.mjs`, zero dependencies. It enforces `type` (with
  `integer` checked by `Number.isInteger`, and type unions such as `["integer", "null"]`), `enum`, `const`, `required`,
  `properties`, `items`, `$ref` (to `#/$defs/...`), `pattern`, `minimum`, `maximum`, `exclusiveMinimum`,
  `exclusiveMaximum`, `minItems`, `maxItems`, `minLength`, `maxLength` and `uniqueItems`. Annotation keywords
  (`description`, `title`, `$schema`, `$id`, `$defs`) are ignored. **Any other keyword throws**, so the schema can never
  ask for a rule the validator silently skips.
- `validate()` runs every family against the schema root and every accessory catalog against
  `#/$defs/accessoryCatalog`. When the caller does not pass `data.schema` (as `build.mjs` does), it loads
  `data/schema.json` itself, so the build enforces the schema too. Errors read like
  `families/cisco/c9200: schema: /models/0/accessPorts/0/count must be integer (got 23.5)`.
- Removed the hand-written checks the schema now covers, and the duplicated enum constants: lifecycle status, mounting,
  modelingLimitation type, required family strings, routing tier, role, maxMembers, mlag fields, empty models, power
  and model redundancy, access and fabric port count/speed/media/PoE, PoE budget config and watts, switchingGbps,
  formFactor, accessory vendor/source/opticsMatrixUrl presence, empty parts, part sku/category/speed/formFactor/media/
  distance/verified/appliesTo types and reach values.
- Kept the checks a schema cannot express: unknown sources, uplink keys and appliesTo family ids, duplicate family ids,
  SKUs and accessory ids, needs at least one port group, SFP ports cannot carry PoE, PoE ports versus budgets, budget
  over port capacity (warning), transceivers need a reach, lifecycle dates are real calendar dates, endOfSaleDate
  required once past current, operatingTempC min below max, modelingLimitation needs a flag and a note, URLs (step 1),
  and the housekeeping warnings.
- To keep behavior the same after removing those checks, `data/schema.json` gained the constraints the code used to
  enforce: `minLength: 1` on `vendor`, `family`, `source`, `routeScale`, `macTable`, `licensing`, `mlag.tech`,
  `mlag.note`, `redundancy.detail`, model and part `sku`, model `source`, PoE budget `config`, catalog `vendor` and
  `source`, and `appliesTo` items; `minimum: 1` on `stacking.maxMembers`; `exclusiveMinimum: 0` on `switchingGbps`
  (null still allowed); and the accessory `speedGbps` enum `[1, 10, 20, 25, 40, 50, 100, 120, 400, null]`, which was
  only in its description before.
- README: new "Validation" section describing the schema enforcement.

## Existing data this exposed

None. With full enforcement the 84 families and 10 accessory catalogs produce 0 schema errors: every model has
`forwardingMpps` (number or null), every port count is an integer, and every `maxMembers` is an integer >= 1 or null.
So there are no data fixes to list.

## Tests

New: missing required field (`forwardingMpps` on a model, `macsec` on a family), fractional port count (23.5),
`maxMembers` of 2.5, "8" and 0 rejected and null accepted, the schema is enforced when the caller does not pass it,
and an unsupported schema keyword throws. The existing "speed outside the allowed set" test now matches the schema
message.

## Checks

- `npm test`: 51 pass, 0 fail.
- `npm run validate`: 0 errors, 46 warnings (same as step 2).
- `npm run build`: passes.

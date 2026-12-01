# Review step 9: Meter S1/S2/S3 switching capacity not stated

Base branch: `review/8-wrap-up`. Approved by Dan after step 2 ("needs your OK" item 1).

## Finding (verified)

Dan pasted the full S1, S2 and S3 specification text from docs.meter.com/hardware/switches/s1, s2 and s3. It matches
the values stored in step 2, and none of the three pages states a switching capacity or forwarding rate. The stored
values were:

```json
"sku": "S1", ... "switchingGbps": 420,
"sku": "S2", ... "switchingGbps": 540,
"sku": "S3", ... "switchingGbps": 420,
```

Each is exactly the port total times 2 (S1: 24x 2.5G + 6x 25G = 210G; S2: 48x 2.5G + 6x 25G = 270G; S3: 6x 25G +
6x 10G = 210G), so they were derived, not stated.

## What changed

- `switchingGbps` is `null` on S1, S2 and S3, as on the 12-port SFP switch since step 2. The repo rule is "not stated"
  instead of derived values.
- `switchingGbps` is removed from the `verify` lists on `ms` and `ms3`, and the verifyNotes now say switching capacity
  is not stated on the spec pages. The buffer flags (S1 "3MB" vs S2/S3 "3M bits") stay.
- Test: every Meter model's `switchingGbps` is null.

## Checks

- `npm test`: 67 tests, 66 pass, 0 fail, 1 todo.
- `npm run validate`: 0 errors, 49 warnings (step 8: 46). The 3 new warnings are
  `S1 (ms)`, `S2 (ms)` and `S3 (ms3)`: switchingGbps not published (null). They are expected.
- `npm run build`: passes.

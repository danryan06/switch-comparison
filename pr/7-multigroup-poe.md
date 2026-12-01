# Review step 7: multi-group PoE (regression test, UI note, proposed fix). Needs your OK

Base branch: `review/6-image-domains`.

## Finding (verified)

`src/sizer.js`, `sizeOne()`:

```js
/* Devices are whole: with u switches, some switch carries ceil(qty/u) of each group.
   Size the supply for that busiest switch, not for an even split of the total watts. */
const perSw = req.groups.reduce((a, g) => a + Math.ceil(g.qty / u) * g.w, 0) * (1 + req.head / 100);
```

For one group this is exact and intentional: the busiest switch really carries ceil(qty/u) devices (the existing test
"sizes the supply for the busiest switch, not an even split" pins it). Across several groups it assumes every group's
busiest share lands on the same switch. Two groups of one 60 W device on 90 W switches: for any u >= 1,
perSw = ceil(1/u) x 60 + ceil(1/u) x 60 = 120 W > 90 W, so the model is rejected with "Needs more than 12 switches",
even though two switches with one device each (60 W per switch) is a valid design.

## What changed

- `test/sizer.test.mjs`: new fixture model P90-8P (8x 1G at 60 W, one 90 W budget) and a "multi-group PoE" suite:
  - passing: one group of two 60 W devices sizes to 2 switches at 60 W per switch (the intentional single-group rule).
  - **expected failure**: "two groups of one 60 W device each fit on two 90 W switches", marked with node:test `todo`
    ("multi-group PoE over-counts; fix proposed, needs your OK"). It runs and fails today, and is reported as TODO
    rather than a failure, so `npm test` stays green. Remove `todo` when the fix lands.
- `src/index.html`: a short note above the results, shown only when two or more device groups draw PoE: "PoE is sized
  conservatively: with several switches, the supply must cover the busiest switch carrying its share of every device
  group at once (for example 2 groups of 1 device each count as both devices on one switch). With several small groups
  this can overstate the load, so a design may fit with fewer switches or smaller supplies than shown."
- No change to the sizing itself.

## Proposed fix (not implemented)

Replace the per-group ceiling sum with an explicit placement of devices onto the u switches, then size the supply for
the most loaded switch:

1. Expand the PoE demand into device classes (group watts, speed, count). Sort by watts descending.
2. Place devices greedily (longest-processing-time first): each device goes on the switch with the lowest current PoE
   load that still has a free copper port meeting its speed and per-port watts. Ports per switch come from the model's
   port groups, consumed the same way `portsFeasible()` does (slowest, lowest-PoE port that fits).
3. perSw = the highest switch load after placement, times (1 + headroom).
4. Keep the result never below the true lower bound max(ceil(total W / u), largest single device W), and never above
   today's figure (take the minimum of the placement result and the current ceiling sum), so no design that fits today
   stops fitting.

Properties: for a single group the placement gives exactly ceil(qty/u) x w, so single-group results do not change.
For the regression case it gives 60 W per switch and u = 2. Greedy placement is a heuristic (bin packing is NP-hard),
but with at most 12 switches and the device counts this tool sees it is cheap and always at least as good as today.
Data ports and fiber demand would stay in `portsFeasible()`; a later refinement could place them in the same pass so
port and power placement agree exactly.

Tests to add with the fix: the regression case (un-`todo` it), three groups of mixed watts against a hand-computed
optimum, single-group results identical to today across the real catalog, and the real-catalog "every fit actually
meets the request" check.

## Checks

- `npm test`: 66 tests, 65 pass, 0 fail, 1 todo (the expected failure).
- `npm run validate`: 0 errors, 46 warnings (same as step 6).
- `npm run build`: passes. Checked in a headless browser: the note shows with the default two device groups and the
  page has no script errors.

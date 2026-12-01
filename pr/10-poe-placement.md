# Review step 10: port-aware PoE placement

Base branch: `review/9-meter-switching`. Approved by Dan (the fix proposed in `pr/7-multigroup-poe.md`, with two
conditions: the placement respects each switch's ports, and the result card shows it).

## What changed

- `src/sizer.js`:
  - `portsFeasible()` is split so its port-matching loop (`fitsInventory()`) can be reused. Its behavior is unchanged.
  - New exported `placePoe(s, groups, u, rest)`. It places each powered device, heaviest first (then fastest), on the
    least-loaded switch that still has a free copper port meeting the device's speed and wattage. On that switch the
    device takes the slowest, lowest-PoE port that fits. Afterwards the unpowered demand (data and fiber ports) must
    still fit in the leftover ports, pooled across switches since it draws no power. It returns the per-switch loads,
    the devices on each switch, the max, and the lower bound max(total W / u, heaviest device). It returns null if
    the greedy placement cannot place everything.
  - `sizeOne()` sizes the supply for `min(placement max, old bound)`, where the old bound is
    sum(ceil(qty/u) x W). So no design that fit before stops fitting, and a single group gives exactly ceil(qty/u) x W
    as before. Headroom applies on top, as before. The plan carries `place` (the placement it was sized on, or null).
- `src/index.html`: for multi-switch results, the card lists the PoE placement per switch, including headroom, so it
  matches the "busiest switch" figure. Identical consecutive switches are merged ("Switches 2 to 4: ...") and the list
  is marked "(optimal)" when it reaches the lower bound. The step 7 note is shortened to: "PoE is sized for the busiest
  switch after spreading the devices across the switches, heaviest first, within each switch's ports. Each result shows
  the placement it was sized on."
- README: the "Size a closet" bullet describes the placement.

## Tests

- The step 7 regression test (two groups of one 60 W device on 90 W switches) is now a normal test and passes: 2
  switches, 60 W each, one device per switch.
- Three mixed groups (60 + 45 + 30 W on 90 W switches) match the hand-computed optimum: 2 switches, {60} and {45, 30},
  75 W busiest. The old bound needed 135 W per switch at any count.
- Headroom applies to the placed load.
- Port limits: no switch gets more 60 W devices than it has 60 W ports. More devices than ports gives null, and so
  does leftover ports that cannot hold the data ports.
- The lower bound is reported, and reached on a perfect split.
- Real catalog, single group: across five demands and every model, the busiest-switch figure is identical to the old
  ceil(qty/u) rule.
- Real catalog, mixed groups (APs, phones, cameras, data): never above the old bound. Every switch's load is within its
  supply and its ports, every device is placed, and at least one model improves.

## Effect on results

Compared with `review/9-meter-switching` (unstacked, 10% headroom) on six closets: the default closet, 40 APs + 40
phones, APs/phones/cameras plus data, a compact closet, a small three-group closet, and one group of 100 devices.
No result got worse and nothing was lost. One plan needs fewer switches (APs/phones/cameras closet); everything else is
the same. That is expected: most fits are a single switch, where placement does not apply, and supply sizes are coarse
enough to absorb the old over-count in typical closets. The fix matters most for closets with a few large devices on
small budgets (the regression case), and the per-switch breakdown makes every multi-switch PoE figure checkable.

Checked in a headless browser with 40 APs: a 3 x 5720-48MXW card shows "PoE placement per switch, incl. 10% headroom"
with 762 / 767 / 759 W, and the card's "busiest switch 767 W" matches. No script errors.

## Checks

- `npm test`: 73 tests, 73 pass, 0 fail, 0 todo.
- `npm run validate`: 0 errors, 49 warnings (same as step 9).
- `npm run build`: passes.

# Review step 5: stack limits and three-tier sizer results

Base branch: `review/4-juniper-vc-ports`.

## Finding (verified)

On main, `sizeOne()` only attached warning notes when a plan could not be one stack, and `sizeAll()` ranked every plan
together:

```js
if (req.stack && u > 1 && f.stack.max === 1) notes.push({ w: 1, t: "Not stackable: managed as separate switches" });
...
if (req.stack && f.stack.max !== null && f.stack.max > 1 && u > f.stack.max) notes.push({ w: 1, t: `Exceeds the ${f.stack.max}-member ${f.stack.t} limit` });
...
ok.sort((a, b) => a.u - b.u || ...);
return { ok, rej };
```

So with "Stack the switches as one logical unit" checked, a 10-switch Catalyst 9300 plan (StackWise-480 allows 8) or
five separate non-stackable switches ranked among real one-stack fits, flagged only by a small orange note.

## What changed (approved design)

- `src/sizer.js`:
  - New exported `stackSplit(u, max)`: fills each stack before the next (9 with a limit of 8 is `[8, 1]`).
  - `sizeOne()` plans now carry `tier`, `reason` and `stacks`. With stacking asked for and more than one switch:
    `maxMembers: 1` gives `tier: "separate"`, reason "Not stackable: N separate switches"; a stackable family over its
    limit gives `tier: "multi"`, `stacks: [8, 1]`, reason "2 stacks (8 + 1): StackWise-480 allows 8 members".
    Otherwise `tier: "fit"`. The two old warning notes are replaced by these reasons. `maxMembers: null` (FortiLink
    fabric) stays a fit with its existing "No hardware stack" note.
  - `sizeAll()` returns `{ ok, multi, separate, rej }`. Each list is ranked on its own with the same order as before.
    Without stacking, `multi` and `separate` are always empty and `ok` is exactly what main returned.
- `src/index.html`: below the main results, two `<details>` groups, collapsed by default and hidden when empty:
  "Needs more than one stack (N)" and "Can't stack: separate switches (N)". Each item shows the switch count and model
  (opening the spec dialog), the family, and its reason. The title reads "N models fit as one stack" when stacking is
  on, and "Nothing fits as one stack" with a pointer to the groups when only secondary designs exist.
- README: the "Size a closet" bullet describes the three tiers.

## Tests

- Stack exceeding max members: 9 x A-24P with an 8-member limit lands in `multi`, `stacks` `[8, 1]`, reason
  "2 stacks (8 + 1): AcmeStack allows 8 members", and is not in `ok`.
- Non-stackable family with multiple switches: 2 x SOLO-24P lands in `separate`; a single SOLO-24P is still a fit.
- FortiLink-style family (`maxMembers: null`) stays in `ok` with its note.
- Unchecked stacking unchanged: all plans in `ok`, `multi` and `separate` empty, no stacking reasons or notes.
- Real catalog: every stacked `ok` plan fits one stack, every `multi` plan exceeds a limit above 1, every `separate`
  plan is `maxMembers: 1`.
- `stackSplit` unit cases.

Also compared main's sizer and data with this branch on five closets (stacking on and off). With stacking off, all five
result lists are identical, in the same order. With stacking on, the same plans appear across the three tiers; the only
differences are the EX4100 family uplink counts from step 4.

Checked in a headless browser: both groups render collapsed with reasons, for example
"10 x 6200M ... (HPE Aruba CX 6200M · R8Q71A): 2 stacks (8 + 2): VSF allows 8 members" and
"5 x 720XP-96ZC2-M-S (Arista 720XP · CCS-720XP-96ZC2-M-S): Not stackable: 5 separate switches"; unchecking stacking
hides both and shows "29 models fit". No script errors (only file:// font loading notices).

## Checks

- `npm test`: 63 pass, 0 fail.
- `npm run validate`: 0 errors, 46 warnings (same as step 4).
- `npm run build`: passes.

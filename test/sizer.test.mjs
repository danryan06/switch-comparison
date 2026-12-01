import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, usableW, portsFeasible, placePoe, uplinkAvail, stackReserved, stackSplit, sizeOne, sizeAll } from '../src/sizer.js';
import { loadData } from '../scripts/lib.mjs';

/* A small, hand-built catalog so each rule can be pinned down exactly. */
function fixture() {
  const fam = (id, extra, models) => ({
    id, vendor: extra.vendor || 'Acme', family: id.toUpperCase(), role: extra.role,
    stacking: { tech: 'AcmeStack', maxMembers: 8, reservedPorts: extra.rp ?? null, ...(extra.stacking || {}) },
    routing: { tier: extra.tier || 'full', bgp: extra.bgp ?? true },
    power: { redundancy: { supported: true, detail: 'x' } },
    lifecycle: extra.lifecycle, models
  });
  return {
    sources: { s: { title: 'Datasheet', url: 'https://example.com', retrieved: '2026-01-01' } },
    uplinks: {
      up4x10: { modular: false, options: [{ label: '4x 10G SFP+', ports: [{ count: 4, speedGbps: 10 }] }] },
      upmod: { modular: true, options: [{ label: 'NM-2Y: 2x 25G', ports: [{ count: 2, speedGbps: 25 }] }, { label: 'NM-8X: 8x 10G', ports: [{ count: 8, speedGbps: 10 }] }] }
    },
    families: [
      fam('a', {}, [
        { sku: 'A-24P', accessPorts: [{ count: 24, speedGbps: 1, poeWatts: 30 }], uplinks: 'up4x10',
          poeBudgets: [{ config: '1x 740W', watts: 740 }, { config: '1x 470W', watts: 470 }, { config: '1x 370W', watts: 370 }], switchingGbps: 128 },
        { sku: 'A-48P', accessPorts: [{ count: 48, speedGbps: 1, poeWatts: 30 }], uplinks: 'up4x10',
          poeBudgets: [{ config: '1x 1440W', watts: 1440 }], switchingGbps: 176 },
        { sku: 'A-24T', accessPorts: [{ count: 24, speedGbps: 1, poeWatts: 0 }], uplinks: 'up4x10', switchingGbps: 128 },
        { sku: 'A-MG', accessPorts: [{ count: 8, speedGbps: 5, poeWatts: 60 }, { count: 16, speedGbps: 1, poeWatts: 30 }], uplinks: 'upmod',
          poeBudgets: [{ config: '2000W', watts: 2000 }], switchingGbps: 200 },
        { sku: 'A-SFP', accessPorts: [{ count: 24, speedGbps: 10, poeWatts: 0, media: 'sfp' }], uplinks: 'up4x10', switchingGbps: 480 }
      ]),
      fam('eol', { lifecycle: { status: 'endOfSale', endOfSaleDate: '2025-01-01' } }, [
        { sku: 'OLD-24P', accessPorts: [{ count: 24, speedGbps: 1, poeWatts: 30 }], uplinks: 'up4x10', poeBudgets: [{ config: '370W', watts: 370 }], switchingGbps: 56 }
      ]),
      fam('l2', { tier: 'l2', bgp: false }, [
        { sku: 'L2-24P', accessPorts: [{ count: 24, speedGbps: 1, poeWatts: 30 }], uplinks: 'up4x10', poeBudgets: [{ config: '370W', watts: 370 }], switchingGbps: 56 }
      ]),
      fam('vsf', { rp: { count: 2, speedGbps: null }, vendor: 'Vsfco', stacking: { tech: 'VSF' } }, [
        { sku: 'V-24P', accessPorts: [{ count: 24, speedGbps: 1, poeWatts: 30 }], uplinks: 'up4x10', poeBudgets: [{ config: '740W', watts: 740 }], switchingGbps: 128 }
      ]),
      fam('solo', { vendor: 'Soloco', stacking: { tech: 'None', maxMembers: 1 } }, [
        { sku: 'SOLO-24P', accessPorts: [{ count: 24, speedGbps: 1, poeWatts: 30 }], uplinks: 'up4x10', poeBudgets: [{ config: '740W', watts: 740 }], switchingGbps: 128 }
      ]),
      fam('fab', { vendor: 'Fabco', stacking: { tech: 'FabricLink', maxMembers: null } }, [
        { sku: 'FAB-24P', accessPorts: [{ count: 24, speedGbps: 1, poeWatts: 30 }], uplinks: 'up4x10', poeBudgets: [{ config: '740W', watts: 740 }], switchingGbps: 128 }
      ]),
      fam('p90', { vendor: 'Ninetyco' }, [
        { sku: 'P90-8P', accessPorts: [{ count: 8, speedGbps: 1, poeWatts: 60 }], uplinks: 'up4x10', poeBudgets: [{ config: '90W', watts: 90 }], switchingGbps: 16 }
      ]),
      fam('agg', { role: 'aggregation' }, [
        { sku: 'AGG-48Y', accessPorts: [{ count: 48, speedGbps: 25, poeWatts: 0, media: 'sfp' }], switchingGbps: 4000 }
      ])
    ]
  };
}

const req = over => ({ groups: [], data: 0, fibN: 0, fibS: 10, upN: 0, upS: 10, ff: '', env: '', l3: 'l2', head: 0, stack: true, eos: false, vendors: new Set(), ...over });
const model = buildModel(fixture());
const sku = id => model.SKUS.find(s => s.sku === id);

describe('buildModel', () => {
  test('normalizes ports, budgets and defaults', () => {
    const s = sku('A-SFP');
    assert.deepEqual(s.ports, [[24, 10, 0, 'sfp']]);
    assert.equal(sku('A-24P').ports[0][3], 'rj45', 'media defaults to rj45');
    assert.equal(s.ff, '1RU', 'form factor defaults to 1RU');
    assert.deepEqual(sku('A-24P').lc, { status: 'current' }, 'no lifecycle means current');
    assert.equal(sku('OLD-24P').lc.status, 'endOfSale', 'models inherit the family lifecycle');
    assert.equal(model.upMod.upmod, true);
    assert.equal(model.FAM.agg.role, 'aggregation');
  });
});

describe('usableW', () => {
  test('caps a budget at what the ports can draw', () => {
    const s = sku('A-24P'); // 24 x 30 W = 720 W of port capacity
    assert.equal(usableW(s, ['x', 740]), 720);
    assert.equal(usableW(s, ['x', 370]), 370);
  });
});

describe('portsFeasible', () => {
  const s = sku('A-MG'); // 8x 5G/60W + 16x 1G/30W
  test('fast or high-power demand needs the matching ports', () => {
    assert.equal(portsFeasible(s, [{ qty: 8, w: 60, spd: 5, m: 'rj45' }], 1), true);
    assert.equal(portsFeasible(s, [{ qty: 9, w: 60, spd: 5, m: 'rj45' }], 1), false);
  });
  test('slow demand does not consume the scarce fast ports first', () => {
    const dem = [{ qty: 16, w: 30, spd: 1, m: 'rj45' }, { qty: 8, w: 60, spd: 5, m: 'rj45' }];
    assert.equal(portsFeasible(s, dem, 1), true);
  });
  test('scales with the number of switches', () => {
    assert.equal(portsFeasible(s, [{ qty: 16, w: 60, spd: 5, m: 'rj45' }], 2), true);
  });
  test('copper and fiber demand never share ports', () => {
    assert.equal(portsFeasible(s, [{ qty: 1, w: 0, spd: 1, m: 'sfp' }], 1), false);
  });
});

describe('uplinkAvail', () => {
  test('counts only uplinks at or above the requested speed, using the best option', () => {
    assert.equal(uplinkAvail(model, sku('A-MG'), req({ upS: 10 }), 1).per, 8);
    assert.equal(uplinkAvail(model, sku('A-MG'), req({ upS: 25 }), 1).per, 2);
    assert.equal(uplinkAvail(model, sku('A-24P'), req({ upS: 25 }), 1).per, 0);
  });
  test('Aruba-style VSF (reservedPorts 2, speed null) keeps taking two uplinks per member', () => {
    const r = uplinkAvail(model, sku('V-24P'), req({ upS: 10, stack: true }), 3);
    assert.equal(r.stk, 6);
    assert.equal(r.n, 12 - 6);
    assert.equal(uplinkAvail(model, sku('V-24P'), req({ upS: 10, stack: false }), 3).n, 12);
    assert.equal(uplinkAvail(model, sku('V-24P'), req({ upS: 10, stack: true }), 1).n, 4, 'a single switch reserves nothing');
  });
  test('dedicated stack ports (reservedPorts null) cost no uplinks', () => {
    assert.equal(uplinkAvail(model, sku('A-24P'), req({ upS: 10, stack: true }), 3).n, 12);
  });
});

describe('Juniper Virtual Chassis port accounting (real catalog)', () => {
  const real = buildModel(loadData());
  const s = id => real.SKUS.find(x => x.sku === id);
  const up = (id, upS, u, stack = true) => uplinkAvail(real, s(id), req({ upS, stack }), u);
  test('EX4100 reserves its 4x 25G SFP28 VC ports per member', () => {
    // 4x 10G SFP+ uplinks + 4x 25G SFP28 VC ports per switch.
    assert.deepEqual(s('EX4100-24P').rp, { count: 4, speedGbps: 25 });
    const r = up('EX4100-24P', 10, 3);
    assert.equal(r.per, 8);
    assert.equal(r.stk, 12);
    assert.equal(r.n, 12, '3 members x (8 - 4)');
    assert.equal(up('EX4100-24P', 25, 3).n, 0, 'the only 25G ports are the VC ports');
    assert.equal(up('EX4100-24P', 10, 3, false).n, 24, 'unstacked keeps every port');
  });
  test('EX4100-F reserves its 4x 10G SFP+ VC ports per member, 12-port models included', () => {
    assert.equal(up('EX4100-F-24P', 10, 2).n, 8, '2 members x (8 - 4)');
    assert.equal(up('EX4100-F-24P', 10, 2).stk, 8);
    assert.equal(up('EX4100-F-12P', 10, 2).n, 4, '2 members x (2 RJ45 + 4 SFP+ - 4)');
  });
  test('EX4100-H: the 12-port model reserves 2 VC ports, the 24-port models reserve 4', () => {
    assert.deepEqual(s('EX4100-H-12MP').rp, { count: 2, speedGbps: 10 });
    assert.deepEqual(s('EX4100-H-24MP').rp, { count: 4, speedGbps: 10 });
    assert.equal(up('EX4100-H-12MP', 10, 2).n, 4, '2 members x (4 - 2)');
    assert.equal(up('EX4100-H-12MP', 10, 2).stk, 4);
    assert.equal(up('EX4100-H-24MP', 10, 2).n, 8, '2 members x (8 - 4)');
    assert.equal(up('EX4100-H-24MP', 10, 2).stk, 8);
    assert.equal(up('EX4100-H-24F', 10, 2).n, 8);
  });
  test('reserved ports slower than the requested uplink speed cost nothing', () => {
    const o = { p: [[4, 10], [2, 100]] };
    assert.equal(stackReserved({ count: 4, speedGbps: 10 }, o, 25), 0);
    assert.equal(stackReserved({ count: 4, speedGbps: 10 }, o, 10), 4);
    assert.equal(stackReserved({ count: 2, speedGbps: null }, o, 25), 2);
    assert.equal(stackReserved(null, o, 10), 0);
  });
});

describe('sizeOne', () => {
  test('one switch with the smallest supply that covers the load', () => {
    const r = sizeOne(model, sku('A-24P'), req({ groups: [{ qty: 10, w: 30, spd: 1 }] }));
    assert.equal(r.u, 1);
    assert.deepEqual(r.cfg, ['1x 370W', 370, 0]);
    assert.equal(r.W, 300);
  });
  test('sizes the supply for the busiest switch, not an even split', () => {
    // 31 devices at 30 W on 24-port switches: 2 switches, and the busiest carries 16 devices = 480 W.
    // An even split (465 W) would wrongly fit the 470 W supply.
    const r = sizeOne(model, sku('A-24P'), req({ groups: [{ qty: 31, w: 30, spd: 1 }] }));
    assert.equal(r.u, 2);
    assert.equal(r.perSw, 480);
    assert.equal(r.cfg[1], 740);
  });
  test('PoE headroom is applied to the load', () => {
    const r = sizeOne(model, sku('A-24P'), req({ groups: [{ qty: 12, w: 30, spd: 1 }], head: 10 }));
    assert.equal(Math.round(r.W), 396);
    assert.equal(r.cfg[1], 470, '396 W needs more than the 370 W supply');
  });
  test('out-of-scope models return null', () => {
    assert.equal(sizeOne(model, sku('AGG-48Y'), req({ data: 4 })), null, 'aggregation families never size');
    assert.equal(sizeOne(model, sku('A-24P'), req({ vendors: new Set(['Other']) })), null, 'vendor filter');
    assert.equal(sizeOne(model, sku('A-MG'), req({ ff: 'small' })), null, 'form factor filter');
  });
  test('each rejection names its reason', () => {
    const ap = { groups: [{ qty: 4, w: 30, spd: 1 }] };
    assert.equal(sizeOne(model, sku('OLD-24P'), req(ap)).rej, 'End of sale');
    assert.equal(sizeOne(model, sku('OLD-24P'), req({ ...ap, eos: true })).u, 1, 'allowed when end-of-sale is included');
    assert.match(sizeOne(model, sku('L2-24P'), req({ ...ap, l3: 'ospf' })).rej, /Layer 2 only/);
    assert.equal(sizeOne(model, sku('A-24P'), req({ fibN: 2 })).rej, 'No SFP access ports');
    assert.equal(sizeOne(model, sku('A-SFP'), req({ fibN: 2, fibS: 25 })).rej, 'No 25G SFP access ports');
    assert.equal(sizeOne(model, sku('A-24T'), req(ap)).rej, 'No ports deliver 30W');
    assert.equal(sizeOne(model, sku('A-24P'), req({ groups: [{ qty: 1, w: 60, spd: 1 }] })).rej, 'No ports deliver 60W');
    assert.equal(sizeOne(model, sku('A-24P'), req({ groups: [{ qty: 1, w: 30, spd: 5 }] })).rej, 'No 5G copper ports');
    assert.equal(sizeOne(model, sku('A-24P'), req({ upN: 1, upS: 25 })).rej, 'No 25G uplinks');
    assert.equal(sizeOne(model, sku('A-24P'), req({ data: 24 * 13 })).rej, 'Needs more than 12 switches');
    assert.equal(sizeOne(model, sku('A-SFP'), req({ fibN: 4, env: 'rugged' })).rej, 'Not built for rugged environments');
  });
  test('notes flag VSF uplink use and modular uplinks', () => {
    const v = sizeOne(model, sku('V-24P'), req({ data: 40, upN: 2, stack: true }));
    assert.equal(v.u, 2);
    assert.ok(v.notes.some(n => n.t === 'VSF stacking uses 4 uplink ports, leaving 4'), JSON.stringify(v.notes));
    const m = sizeOne(model, sku('A-MG'), req({ upN: 2, upS: 25 }));
    assert.ok(m.notes.some(n => /Uplink module required: NM-2Y/.test(n.t)));
  });
});

describe('sizeAll', () => {
  test('ranks fewest switches first, then the smallest usable supply', () => {
    const { ok, rej } = sizeAll(model, req({ groups: [{ qty: 30, w: 30, spd: 1 }] }));
    const order = ok.map(r => `${r.s.sku}x${r.u}`);
    assert.equal(order[0], 'A-48Px1', 'one 48-port switch beats two 24-port switches');
    assert.ok(order.indexOf('A-48Px1') < order.indexOf('A-24Px2'));
    assert.ok(rej['End of sale'].includes('OLD-24P'));
    assert.ok(!ok.some(r => r.s.sku === 'AGG-48Y'));
  });
});

describe('multi-group PoE (port-aware device placement)', () => {
  test('one group: the busiest switch carries ceil(qty/u) devices (intentional)', () => {
    // Two 60 W devices in ONE group on 90 W switches: 2 switches, one device each.
    const r = sizeOne(model, sku('P90-8P'), req({ groups: [{ qty: 2, w: 60, spd: 1 }] }));
    assert.equal(r.u, 2);
    assert.equal(r.perSw, 60);
  });
  /* Regression (step 7): summing ceil(qty/u) across groups put one device of every group on the same switch,
     120 W on each of two 90 W switches, so the model never fit. Placement puts one device on each switch. */
  test('two groups of one 60 W device each fit on two 90 W switches', () => {
    const r = sizeOne(model, sku('P90-8P'), req({ groups: [{ qty: 1, w: 60, spd: 1, name: 'AP' }, { qty: 1, w: 60, spd: 1, name: 'Camera' }] }));
    assert.ok(!r.rej, `rejected: ${r.rej}`);
    assert.equal(r.u, 2);
    assert.equal(r.perSw, 60);
    assert.deepEqual(r.place.loads, [60, 60]);
    assert.deepEqual(r.place.groups, [[{ name: 'AP', n: 1, w: 60 }], [{ name: 'Camera', n: 1, w: 60 }]]);
  });
  test('three mixed groups match the hand-computed optimum', () => {
    // 60 + 45 + 30 W on 90 W switches. One switch cannot carry 135 W; the old bound needed 135 W on every
    // switch at any count. Best split on two switches: {60} and {45, 30} = 75 W, which is also optimal.
    const r = sizeOne(model, sku('P90-8P'), req({ groups: [{ qty: 1, w: 60, spd: 1, name: 'A' }, { qty: 1, w: 45, spd: 1, name: 'B' }, { qty: 1, w: 30, spd: 1, name: 'C' }] }));
    assert.equal(r.u, 2);
    assert.equal(r.perSw, 75);
    assert.deepEqual([...r.place.loads].sort((a, b) => a - b), [60, 75]);
  });
  test('headroom applies to the placed load', () => {
    const r = sizeOne(model, sku('P90-8P'), req({ groups: [{ qty: 1, w: 60, spd: 1 }, { qty: 1, w: 20, spd: 1 }], head: 10 }));
    assert.equal(r.u, 1);
    assert.equal(Math.round(r.perSw), 88);
  });
  test('placement respects each switch\'s ports', () => {
    // A-MG has 8x 5G/60 W and 16x 1G/30 W per switch. Ten 60 W devices cannot share one switch's
    // eight 60 W ports, so two switches carry them, and no switch gets more than eight.
    const pl = placePoe(sku('A-MG'), [{ qty: 10, w: 60, spd: 1, name: 'AP' }, { qty: 20, w: 15, spd: 1, name: 'Phone' }], 2);
    assert.ok(pl);
    for (const g of pl.groups) assert.ok((g.find(x => x.name === 'AP')?.n || 0) <= 8);
    assert.equal(placePoe(sku('A-MG'), [{ qty: 17, w: 60, spd: 1 }], 2), null, 'more 60 W devices than 60 W ports');
    assert.equal(placePoe(sku('A-24P'), [{ qty: 20, w: 30, spd: 1 }], 1, [{ qty: 5, w: 0, spd: 1, m: 'rj45' }]), null, 'leftover ports must still hold the data ports');
  });
  test('the lower bound is reported, and reached when the split is perfect', () => {
    const pl = placePoe(sku('P90-8P'), [{ qty: 2, w: 60, spd: 1 }, { qty: 2, w: 30, spd: 1 }], 2);
    assert.equal(pl.lb, 90);
    assert.equal(pl.max, 90);
  });
});

describe('PoE placement on the real catalog', () => {
  const real = buildModel(loadData());
  const sizedAll = q => real.SKUS.map(s => sizeOne(real, s, q)).filter(r => r && !r.rej);
  test('single-group results are identical to the old ceil(qty/u) rule', () => {
    for (const [qty, w, spd] of [[31, 30, 1], [60, 15.4, 1], [100, 30, 1], [25, 60, 2.5], [9, 90, 1]]) {
      const head = 10;
      for (const r of sizedAll(req({ groups: [{ qty, w, spd, name: 'g' }], head, stack: false })))
        assert.ok(Math.abs(r.perSw - Math.ceil(qty / r.u) * w * (1 + head / 100)) < 1e-9, `${r.s.sku} x${r.u}: ${r.perSw}`);
    }
  });
  test('mixed groups: never above the old bound, every switch within its supply and ports', () => {
    const groups = [{ qty: 14, w: 45, spd: 5, name: 'AP' }, { qty: 50, w: 7, spd: 1, name: 'Phone' }, { qty: 9, w: 15.4, spd: 1, name: 'Camera' }];
    const q = req({ groups, data: 20, head: 0, stack: false });
    let better = 0;
    for (const r of sizedAll(q)) {
      const bound = groups.reduce((a, g) => a + Math.ceil(g.qty / r.u) * g.w, 0);
      assert.ok(r.perSw <= bound + 1e-9, `${r.s.sku}: above the old bound`);
      if (r.perSw < bound - 1e-9) better++;
      if (!r.place) continue;
      assert.equal(r.place.loads.length, r.u);
      for (const [i, load] of r.place.loads.entries()) {
        assert.ok(usableW(r.s, r.cfg) >= load, `${r.s.sku} switch ${i + 1}: supply`);
        const dem = r.place.groups[i].map(x => ({ qty: x.n, w: x.w, spd: groups.find(g => g.name === x.name).spd, m: 'rj45' }));
        assert.ok(portsFeasible(r.s, dem, 1), `${r.s.sku} switch ${i + 1}: ports`);
      }
      assert.equal(r.place.groups.flat().reduce((a, x) => a + x.n, 0), 14 + 50 + 9, 'every device placed');
    }
    assert.ok(better > 0, 'placement improves on the old bound somewhere');
  });
});

describe('stack port reservations verified in step 12 (real catalog)', () => {
  const real = buildModel(loadData());
  const s = id => real.SKUS.find(x => x.sku === id);
  const up = (id, upS, u) => uplinkAvail(real, s(id), req({ upS, stack: true }), u);
  test('Juniper EX3400, EX4400 and EX4000 reserve their 2 VC ports at the VC port speed', () => {
    assert.deepEqual(s('EX3400-24P').rp, { count: 2, speedGbps: 40 });
    assert.equal(up('EX3400-24P', 10, 2).n, 8, '2 x (4x 10G + 2x 40G - 2)');
    assert.equal(up('EX3400-24P', 10, 2).stkSpeed, 40);
    assert.deepEqual(s('EX4400-48P').rp, { count: 2, speedGbps: 100 });
    assert.deepEqual(s('EX4400-24X').rp, { count: 2, speedGbps: 100 });
    assert.deepEqual(s('EX4000-24P').rp, { count: 2, speedGbps: 10 });
    assert.equal(up('EX4000-24P', 10, 2).n, 4, '2 x (4 - 2)');
    assert.deepEqual(s('EX4000-8P').rp, { count: 2, speedGbps: null }, 'the 8P keeps the generic rule (no VC ports listed)');
  });
  test('Extreme 4120, 4220 and 5320 reserve two stacking ports', () => {
    assert.deepEqual(s('4120-24MW-4Y').rp, { count: 2, speedGbps: 100 });
    assert.equal(up('4120-24MW-4Y', 10, 2).n, 8, '2 x (4x 25G + 2x 100G - 2x 100G)');
    assert.deepEqual(s('5320-24P-8XE').rp, { count: 2, speedGbps: 10 });
    assert.equal(up('5320-24P-8XE', 10, 3).n, 18, '3 x (8 - 2)');
  });
  test('ICX 7550 reserves its two base QSFP ports at 40G or 100G by model', () => {
    assert.deepEqual(s('ICX7550-24P').rp, { count: 2, speedGbps: 40 });
    assert.deepEqual(s('ICX7550-24ZP').rp, { count: 2, speedGbps: 100 });
    const r = up('ICX7550-24ZP', 40, 2);
    assert.equal(r.n, 4, 'stacking takes both fixed QSFP28 ports; only the 2X40GQ module leaves uplinks');
    assert.match(r.opt.n, /^ICX7650-2X40GQ/);
  });
  test('ICX 8100: only -X models stack', () => {
    assert.equal(s('ICX8100-24P').smax, 1);
    assert.equal(s('ICX8100-24P-X').smax, 4);
    const r = sizeOne(real, s('ICX8100-48P'), req({ data: 60, stack: true }));
    assert.equal(r.tier, 'separate');
    const x = sizeOne(real, s('ICX8100-48P-X'), req({ data: 60, stack: true }));
    assert.equal(x.tier, 'fit');
  });
});

describe('modular uplinks: built-in ports first, modules when needed', () => {
  const real = buildModel(loadData());
  const s = id => real.SKUS.find(x => x.sku === id);
  const size = (sku, upN, upS) => sizeOne(real, s(sku), req({ data: 10, upN, upS, stack: false }));
  const moduleNote = r => r.notes.find(n => /^Uplink module required/.test(n.t));
  test('EX4400: two 100G uplinks need no module; three need the 100G module', () => {
    const two = size('EX4400-24P', 2, 100);
    assert.equal(two.u, 1);
    assert.ok(two.up.opt.base);
    assert.equal(moduleNote(two), undefined, 'no "module required" note when the built-in ports suffice');
    const three = size('EX4400-24P', 3, 100);
    assert.equal(three.u, 1);
    assert.match(moduleNote(three).t, /1x 100G QSFP28 extension module/);
  });
  test('ICX 7550 uplink modules', () => {
    assert.equal(size('ICX7550-48ZP', 3, 100).u, 1, '48ZP takes the 1X100GQ module');
    assert.match(moduleNote(size('ICX7550-48ZP', 3, 100)).t, /ICX7650-1X100GQ/);
    assert.equal(size('ICX7550-24ZP', 3, 100).u, 2, '24ZP has no 1X100GQ option, so one switch gives only 2x 100G');
    assert.equal(size('ICX7550-24ZP', 4, 25).u, 1);
    assert.match(moduleNote(size('ICX7550-24P', 4, 10)).t, /ICX7650-4X10GF/);
    assert.equal(moduleNote(size('ICX7550-24P', 2, 40)), undefined);
    assert.equal(size('ICX7550-24P', 4, 25).u, 1, '4x 40G (2X40GQ module + fixed QSFP+) meets 25G');
    assert.equal(size('ICX7550-24P', 6, 25).u, 2, 'gigabit models top out at 4 uplinks of 25G or faster (no 4X25GF)');
  });
  test('without an uplink request, the option with the most uplinks is shown', () => {
    assert.match(size('EX4400-24P', 0, 10).up.opt.n, /extension module/);
  });
});

describe('stack limits: three-tier results', () => {
  const nine = 24 * 8 + 1; // data ports that need 9 of the 24-port switches
  test('stackSplit fills each stack before the next', () => {
    assert.deepEqual(stackSplit(9, 8), [8, 1]);
    assert.deepEqual(stackSplit(16, 8), [8, 8]);
    assert.deepEqual(stackSplit(3, 8), [3]);
  });
  test('a stack exceeding max members goes to "needs more than one stack" with its topology', () => {
    const { ok, multi, separate } = sizeAll(model, req({ data: nine, stack: true }));
    const r = multi.find(x => x.s.sku === 'A-24P');
    assert.ok(r, 'A-24P is in multi');
    assert.equal(r.u, 9);
    assert.equal(r.tier, 'multi');
    assert.deepEqual(r.stacks, [8, 1]);
    assert.equal(r.reason, '2 stacks (8 + 1): AcmeStack allows 8 members');
    assert.ok(!ok.some(x => x.s.sku === 'A-24P'), 'never ranked alongside real fits');
    assert.ok(!separate.some(x => x.s.sku === 'A-24P'));
    assert.ok(ok.some(x => x.s.sku === 'A-48P' && x.u === 5), 'A-48P fits as one 5-member stack');
  });
  test('a non-stackable family with several switches goes to "can\'t stack: separate switches"', () => {
    const { ok, multi, separate } = sizeAll(model, req({ data: 30, stack: true }));
    const r = separate.find(x => x.s.sku === 'SOLO-24P');
    assert.ok(r);
    assert.equal(r.u, 2);
    assert.equal(r.tier, 'separate');
    assert.equal(r.reason, 'Not stackable: 2 separate switches');
    assert.ok(!ok.some(x => x.s.sku === 'SOLO-24P'));
    assert.ok(!multi.some(x => x.s.sku === 'SOLO-24P'));
  });
  test('a single non-stackable switch is still a real fit', () => {
    const { ok } = sizeAll(model, req({ data: 20, stack: true }));
    assert.ok(ok.some(x => x.s.sku === 'SOLO-24P' && x.u === 1 && x.tier === 'fit'));
  });
  test('fabric-managed families with no member limit stay in the main results', () => {
    const { ok } = sizeAll(model, req({ data: nine, stack: true }));
    const r = ok.find(x => x.s.sku === 'FAB-24P');
    assert.equal(r.u, 9);
    assert.ok(r.notes.some(n => /No hardware stack: managed as one fabric via FabricLink/.test(n.t)));
  });
  test('stacking unchecked: every plan stays in the main results, as before', () => {
    const unstacked = sizeAll(model, req({ data: nine, stack: false }));
    assert.deepEqual(unstacked.multi, []);
    assert.deepEqual(unstacked.separate, []);
    const order = unstacked.ok.map(r => `${r.s.sku}x${r.u}`);
    assert.ok(order.includes('A-24Px9') && order.includes('SOLO-24Px9'));
    assert.ok(unstacked.ok.every(r => r.tier === 'fit' && r.reason === '' && r.stacks === null));
    assert.ok(unstacked.ok.every(r => !r.notes.some(n => /stack/i.test(n.t))), 'no stacking notes without stacking');
    const sep = sizeAll(model, req({ data: 30, stack: false }));
    assert.ok(sep.ok.some(r => r.s.sku === 'SOLO-24P' && r.u === 2));
  });
  test('real catalog: stacked results split into the three tiers, unstacked has only one', () => {
    const real = buildModel(loadData());
    const big = req({ groups: [{ qty: 200, w: 30, spd: 1 }], data: 300, stack: true });
    const t = sizeAll(real, big);
    for (const r of t.ok) {
      const max = r.s.smax;
      assert.ok(r.u === 1 || max === null || r.u <= max, `${r.s.sku} x${r.u} fits one stack`);
    }
    for (const r of t.multi) assert.ok(r.u > r.s.smax && r.s.smax > 1, r.s.sku);
    for (const r of t.separate) assert.equal(r.s.smax, 1, r.s.sku);
    assert.ok(t.multi.length > 0 && t.separate.length > 0);
    const flat = sizeAll(real, { ...big, stack: false });
    assert.equal(flat.multi.length + flat.separate.length, 0);
  });
});

describe('real catalog', () => {
  const real = buildModel(loadData());
  const request = req({ groups: [{ qty: 12, w: 45, spd: 5 }, { qty: 40, w: 7, spd: 1 }], upN: 2, upS: 10 });
  const { ok, rej } = sizeAll(real, request);
  test('the default closet has fits and ruled-out models', () => {
    assert.ok(ok.length > 0);
    assert.ok(Object.keys(rej).length > 0);
  });
  test('every fit actually meets the request', () => {
    const dem = request.groups.map(g => ({ qty: g.qty, w: g.w, spd: g.spd, m: 'rj45' }));
    for (const r of ok) {
      assert.ok(portsFeasible(r.s, dem, r.u), `${r.s.sku}: ports`);
      assert.ok(r.up.n >= request.upN, `${r.s.sku}: uplinks`);
      assert.ok(usableW(r.s, r.cfg) >= r.perSw, `${r.s.sku}: PoE supply covers the busiest switch`);
      assert.notEqual(real.FAM[r.s.fam].role, 'aggregation', `${r.s.sku}: aggregation excluded`);
      assert.equal(r.s.lc.status, 'current', `${r.s.sku}: end-of-sale excluded by default`);
    }
  });
  test('results are sorted by switch count', () => {
    for (let i = 1; i < ok.length; i++) assert.ok(ok[i - 1].u <= ok[i].u);
  });
});

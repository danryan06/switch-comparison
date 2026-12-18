import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// The shared core is one plain script that defines SearchCore (same file on all three sites).
const core = vm.runInThisContext(fs.readFileSync(new URL('../src/search-core.js', import.meta.url), 'utf8') + '\n;SearchCore');
import { parseSwitchQuery, buildSwitchMatcher } from '../src/search-switch.js';
import { buildModel, totalPorts } from '../src/sizer.js';
import { loadData } from '../scripts/lib.mjs';

/* Plain-language search on the real catalog: how each phrasing is read, and that the switches
   it returns really have what was asked for. */
const M = buildModel(loadData());
const { FAM, U, SKUS } = M;
const parse = q => parseSwitchQuery(q, M, core);
const run = q => SKUS.filter(buildSwitchMatcher(parse(q), M, core));
const labels = q => parse(q).criteria.filter(c => !c.hidden).map(c => c.label);
const maxW = s => s.ports.length ? Math.max(...s.ports.map(p => p[2])) : 0;
const reads = (q, expected) => assert.deepEqual(labels(q), expected, q);

describe('port counts', () => {
  test('every way of writing a port count', () => {
    for (const q of ['24-port', '24 port', '24 ports', '24ports', '24p', '24P', '24 pt', '24-Ports', 'port count 24', '24 PORT'])
      reads(q, ['24 ports']);
  });
  test('ranges and lists', () => {
    reads('at least 24 ports', ['24 or more ports']);
    reads('24+ ports', ['24 or more ports']);
    reads('24 or 48 port', ['24 ports', '48 ports']);
    reads('24/48-port', ['24 ports', '48 ports']);
    assert.ok(run('24 or 48 port').every(s => [24, 48].includes(totalPorts(s))));
    assert.ok(run('at least 24 ports').every(s => totalPorts(s) >= 24));
  });
  test('a bare common size, and qualifiers between the number and "ports"', () => {
    reads('48 PoE switch', ['48 ports', 'PoE (802.3af or better)']);
    assert.deepEqual(labels('24 copper ports').sort(), ['24 ports', 'Copper access ports']);
  });
});

describe('PoE', () => {
  const lvl = (q, w) => assert.deepEqual(parse(q).criteria.filter(c => c.kind === 'poe').map(c => c.value), [w], q);
  test('90W, any capitalization', () => {
    for (const q of ['UPoE+', 'upoe+', 'UPOE+', 'UPoE plus', 'Class 8', 'class 7', '802.3bt Type 4', 'Type 4 PoE', 'PoE++ 90W', 'poe class 8']) lvl(q, 90);
  });
  test('60W', () => {
    for (const q of ['UPoE', 'UPOE', 'upoe', 'PoE++', 'poe++', 'PoE plus plus', '802.3bt', '802.3BT', 'Class 5', 'class 6', 'Type 3', '4PPoE']) lvl(q, 60);
  });
  test('30W', () => {
    for (const q of ['PoE+', 'poe+', 'POE+', 'PoE plus', '802.3at', '802.3AT', 'Class 4', 'class4', 'Type 2']) lvl(q, 30);
  });
  test('any PoE', () => {
    for (const q of ['PoE', 'poe', '802.3af', 'Class 3', 'class 0', 'Type 1']) lvl(q, 15);
  });
  test('a list of classes means the highest', () => {
    lvl('Class 4,5,6', 60);
    lvl('class 4/5/6', 60);
    lvl('classes 5-8', 90);
  });
  test('results carry that much power per port', () => {
    assert.ok(run('UPoE+').every(s => maxW(s) >= 90));
    assert.ok(run('UPoE').every(s => maxW(s) >= 60));
    assert.ok(run('PoE+').every(s => maxW(s) >= 30));
    assert.ok(run('non-PoE').every(s => maxW(s) === 0));
    assert.ok(run('no poe').length > 0 && run('without PoE').every(s => maxW(s) === 0));
  });
  test('per-port watts and total budget', () => {
    reads('60W per port', ['PoE 60W or more per port']);
    reads('740W', ['PoE budget 740W or more']);
    reads('at least 1000W budget', ['PoE budget 1000W or more']);
    reads('PoE budget 1440', ['PoE budget 1440W or more']);
    assert.ok(run('at least 1000W budget').every(s => Math.max(...s.psu.map(b => b[1])) >= 1000));
  });
});

describe('power supplies, stacking, routing', () => {
  test('redundant power', () => {
    for (const q of ['RPS', 'rps', 'redundant power', 'redundant power supplies', 'Redundant PSU', 'dual PSU', 'dual power supplies', '2 PSUs', 'N+1'])
      reads(q, ['Redundant power (RPS)']);
    assert.ok(run('RPS').every(s => s.red.supported === true));
    reads('redundant uplinks', []);
  });
  test('stacking', () => {
    for (const q of ['stackable', 'Stacking', 'stack', 'StackWise', 'virtual chassis', 'VSF']) reads(q, ['Stackable']);
    for (const q of ['non-stackable', 'no stacking', 'standalone']) reads(q, ['Not stackable']);
    reads('stack of 8', ['Stacks 8 or more members']);
    reads('8-member stack', ['Stacks 8 or more members']);
    assert.ok(run('stack of 8').every(s => s.smax >= 8));
    reads('StackWise Virtual', ['MLAG / multichassis pair']);
    reads('MLAG', ['MLAG / multichassis pair']);
  });
  test('routing', () => {
    for (const q of ['Layer 3', 'layer-3', 'L3', 'routing', 'routed access']) assert.ok(labels(q).includes('Layer 3 (routing)'), q);
    assert.ok(run('L3').every(s => FAM[s.fam].l3 !== 'l2'));
    reads('BGP', ['BGP / EVPN']);
    reads('L2 only', ['Layer 2 only']);
  });
});

describe('uplinks', () => {
  const opts = s => (s.up ? U[s.up] : []);
  test('speed, count and type, in either order', () => {
    reads('10G uplinks', ['Uplinks: 10G+']);
    reads('10 Gbps uplink', ['Uplinks: 10G+']);
    reads('4x 10G SFP+ uplinks', ['Uplinks: 4x 10G+ SFP+']);
    reads('4 x 10g uplinks', ['Uplinks: 4x 10G+']);
    reads('2x25G uplinks', ['Uplinks: 2x 25G+']);
    reads('SFP28 uplinks', ['Uplinks: SFP28']);
    reads('uplinks: 25G', ['Uplinks: 25G+']);
    reads('uplinks of 2x 100G QSFP28', ['Uplinks: 2x 100G+ QSFP28']);
    reads('QSFP-DD uplinks', ['Uplinks: QSFP-DD']);
  });
  test('"10G uplinks" is not also read as 10G access ports', () => {
    reads('48 port switch with UPOE and 10G Uplinks', ['48 ports', 'UPoE / 802.3bt Type 3 (60W)', 'Uplinks: 10G+']);
  });
  test('results offer those uplinks', () => {
    assert.ok(run('4x 10G SFP+ uplinks').every(s => opts(s).some(o => /SFP\+/.test(o.n) && o.p.filter(p => p[1] >= 10).reduce((a, p) => a + p[0], 0) >= 4)));
    assert.ok(run('SFP28 uplinks').length > 0);
  });
  test('port types on their own and fast ports', () => {
    reads('QSFP28', ['QSFP28 ports']);
    reads('core switch 100G', ['Aggregation / core', '100G or faster ports (uplink or fabric)']);
  });
});

describe('access ports and form', () => {
  test('mGig and copper', () => {
    for (const q of ['mGig', 'multigig', 'multi-gig', 'NBASE-T', 'mGBase-T']) reads(q, ['mGig (2.5G or faster) access ports']);
    reads('10GBASE-T', ['10GBASE-T copper ports']);
    assert.ok(run('mgig').every(s => s.ports.some(p => p[1] >= 2.5 && p[3] === 'rj45')));
    reads('fiber', ['Fiber (SFP) access ports']);
  });
  test('size and environment', () => {
    reads('fanless', ['Fanless']);
    reads('compact', ['Compact or desktop']);
    reads('1RU', ['1RU']);
    reads('DIN rail', ['DIN rail mount']);
    reads('industrial', ['Rugged / industrial']);
    assert.ok(run('fanless').every(s => s.fanless));
  });
});

describe('vendors and models', () => {
  test('vendors by any name, "or" and "not"', () => {
    reads('aruba', ['HPE Aruba']);
    reads('unifi', ['Ubiquiti']);
    reads('fortiswitch', ['Fortinet']);
    assert.ok(run('cisco').some(s => FAM[s.fam].v === 'Cisco Meraki'), '"cisco" includes Meraki');
    assert.ok(run('aruba or juniper').every(s => ['HPE Aruba', 'Juniper'].includes(FAM[s.fam].v)));
    assert.ok(run('not cisco').every(s => !FAM[s.fam].v.startsWith('Cisco')));
    assert.ok(run('cisco catalyst').every(s => /^Catalyst/.test(FAM[s.fam].name)), 'a product line narrows its vendor');
  });
  test('SKUs are read whole, before their digits can look like specs', () => {
    assert.deepEqual(run('C9300-48P').map(s => s.sku), ['C9300-48P']);
    assert.deepEqual(parse('C9300-48P').criteria, []);
    assert.ok(run('MS250-48*').every(s => s.sku.startsWith('MS250-48')));
    assert.ok(run('ex4100').every(s => /^EX4100/.test(s.sku)));
    assert.ok(!run('Meraki not MS130').some(s => s.sku.startsWith('MS130')), 'not before a model excludes it');
  });
});

describe('shared core', () => {
  test('is the expected version and defines only SearchCore', () => {
    assert.equal(core.SEARCH_CORE_VERSION, 2);
    const src = fs.readFileSync(new URL('../src/search-core.js', import.meta.url), 'utf8');
    assert.ok(!/^\s*(export|import)\s/m.test(src), 'no import/export: it must load as a plain script');
  });
});

describe('the whole sentence', () => {
  test('Cisco tool examples', () => {
    reads('Layer 3, UPoE+, 48 ports, 10 Gbps uplink', ['Layer 3 (routing)', 'UPoE+ / 802.3bt Type 4 (90W)', '48 ports', 'Uplinks: 10G+']);
    reads('24 port PoE switch with redundant power supplies', ['24 ports', 'PoE (802.3af or better)', 'Redundant power (RPS)']);
    const r = run('48-port UPoE+ stackable with RPS and 4x 10G SFP+ uplinks');
    assert.ok(r.length > 0);
    assert.ok(r.every(s => totalPorts(s) === 48 && maxW(s) >= 90 && s.smax > 1 && s.red.supported === true));
  });
  test('unplaced words are reported, filler words are not', () => {
    assert.deepEqual(parse('48 port switch for the gym bleachers').ignored.map(w => w.text), ['gym', 'bleachers']);
  });
  test('chip removal takes out just its words', () => {
    const q = '48 port UPoE+ with RPS';
    const c = parse(q).criteria.find(x => x.kind === 'red');
    assert.equal(core.removeSpan(q, c.start, c.end), '48 port UPoE+');
  });
});

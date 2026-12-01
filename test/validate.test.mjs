import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, loadData, validate, validateAccessoryImages } from '../scripts/lib.mjs';

const fresh = () => {
  const d = loadData();
  d.schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/schema.json'), 'utf8'));
  return d;
};
const errorsOf = d => validate(d).errors;
const has = (list, re) => list.some(e => re.test(e));

describe('validate: the real data', () => {
  test('has no errors', () => {
    assert.deepEqual(errorsOf(fresh()), []);
  });
});

describe('Meter data matches the docs.meter.com spec pages', () => {
  const d = loadData();
  const fam = id => d.families.find(f => f.id === id);
  const model = (id, sku) => fam(id).models.find(m => m.sku === sku);
  test('S2 and S3 buffers are 3 megabits; S1 stays 3 MB', () => {
    assert.equal(fam('ms').buffer, '3 MB');
    assert.equal(model('ms', 'S2').buffer, '3 Mb');
    assert.equal(fam('ms3').buffer, '3 Mb');
  });
  test('switching capacity comes from the meter.com overview; the 12-port has none stated', () => {
    assert.equal(model('ms', 'S1').switchingGbps, 420);
    assert.equal(model('ms', 'S2').switchingGbps, 540);
    assert.equal(model('ms3', 'S3').switchingGbps, 420);
    assert.equal(model('m12', '12-Port SFP').switchingGbps, null);
    assert.ok(fam('ms').additionalSources.includes('meter-switches'));
    assert.ok(fam('ms3').additionalSources.includes('meter-switches'));
  });
  test('values Meter does not state are null or say so, not guessed', () => {
    for (const id of ['ms', 'ms3', 'm12']) {
      const f = fam(id);
      assert.equal(f.power.psuFieldReplaceable, null, id);
      assert.equal(f.fansFieldReplaceable, null, id);
      assert.equal(f.power.redundancy.supported, null, id);
      assert.equal(f.mounting, undefined, id);
      assert.match(f.licensing, /^Not stated/, id);
    }
  });
  test('S2 is not modeled as PoE', () => {
    const s2 = model('ms', 'S2');
    assert.ok(s2.accessPorts.every(p => p.poeWatts === 0));
    assert.deepEqual(s2.poeBudgets, []);
  });
  test('every Meter source is a docs.meter.com spec page or a meter.com page', () => {
    for (const f of d.families.filter(x => x.vendor === 'Meter'))
      for (const k of [f.source, ...(f.additionalSources || []), ...f.models.map(m => m.source).filter(Boolean)]) {
        assert.match(d.sources[k].url, /^https:\/\/(docs|www)\.meter\.com\//, k);
        assert.doesNotMatch(d.sources[k].title, /customer-provided/i, k);
      }
  });
});

describe('RUCKUS ICX 7550 matches the vendor-hosted datasheet (PA-115092.7-EN)', () => {
  const d = loadData();
  const f = d.families.find(x => x.id === 'ricx7550');
  const m = sku => f.models.find(x => x.sku === sku);
  test('cites the CommScope-hosted datasheet, not a reseller copy', () => {
    assert.equal(f.source, 'icx7550cs');
    assert.match(d.sources.icx7550cs.url, /^https:\/\/webresources\.commscope\.com\//);
    assert.equal(d.sources.icx7550, undefined);
  });
  test('switching and forwarding capacity from the spec table', () => {
    assert.deepEqual([m('ICX7550-24ZP').switchingGbps, m('ICX7550-24ZP').forwardingMpps], [900, 669]);
    assert.deepEqual([m('ICX7550-24F').switchingGbps, m('ICX7550-24F').forwardingMpps], [1080, 803]);
    assert.deepEqual([m('ICX7550-24XZP').switchingGbps, m('ICX7550-24XZP').forwardingMpps], [1080, 803]);
  });
  test('two-supply PoE budgets use the lower stated figure', () => {
    const w = sku => m(sku).poeBudgets.map(b => b.watts);
    assert.deepEqual(w('ICX7550-48P'), [1000, 1900, 1624]);
    assert.deepEqual(w('ICX7550-24ZP'), [1000, 1900, 1630]);
    assert.deepEqual(w('ICX7550-48ZP'), [1000, 1858, 1526]);
  });
  test('the 24XZP is in the dataset', () => {
    assert.deepEqual(m('ICX7550-24XZP').accessPorts, [{ count: 24, speedGbps: 10, poeWatts: 90 }]);
  });
});

describe('validate: catches broken data', () => {
  const firstModel = d => d.families[0].models[0];
  test('duplicate SKU', () => {
    const d = fresh();
    d.families[1].models.push(structuredClone(firstModel(d)));
    assert.ok(has(errorsOf(d), /duplicate SKU/));
  });
  test('PoE on an SFP port', () => {
    const d = fresh();
    firstModel(d).accessPorts = [{ count: 4, speedGbps: 10, poeWatts: 30, media: 'sfp' }];
    assert.ok(has(errorsOf(d), /SFP ports cannot carry PoE/));
  });
  test('PoE ports without any PoE budget', () => {
    const d = fresh();
    const m = d.families.flatMap(f => f.models).find(x => (x.poeBudgets || []).length);
    m.poeBudgets = [];
    assert.ok(has(errorsOf(d), /PoE ports but no poeBudgets/));
  });
  test('unknown source', () => {
    const d = fresh();
    d.families[0].source = 'no-such-source';
    assert.ok(has(errorsOf(d), /unknown source "no-such-source"/));
  });
  test('access port speed outside the allowed set', () => {
    const d = fresh();
    firstModel(d).accessPorts[0].speedGbps = 3;
    assert.ok(has(errorsOf(d), /schema: \/models\/0\/accessPorts\/0\/speedGbps must be one of 1, 2.5, 5, 10, 25 \(got 3\)/));
  });
  test('missing required field (forwardingMpps)', () => {
    const d = fresh();
    delete firstModel(d).forwardingMpps;
    assert.ok(has(errorsOf(d), /schema: \/models\/0 is missing required property "forwardingMpps"/));
  });
  test('missing required family field', () => {
    const d = fresh();
    delete d.families[0].macsec;
    assert.ok(has(errorsOf(d), /schema: \(root\) is missing required property "macsec"/));
  });
  test('fractional port count', () => {
    const d = fresh();
    firstModel(d).accessPorts[0].count = 23.5;
    assert.ok(has(errorsOf(d), /schema: \/models\/0\/accessPorts\/0\/count must be integer \(got 23.5\)/));
  });
  test('stacking.maxMembers must be an integer or null', () => {
    for (const bad of [2.5, '8', 0]) {
      const d = fresh();
      d.families[0].stacking.maxMembers = bad;
      assert.ok(has(errorsOf(d), /schema: \/stacking\/maxMembers must be/), String(bad));
    }
    const d = fresh();
    d.families[0].stacking.maxMembers = null;
    assert.deepEqual(errorsOf(d), []);
  });
  test('the not-stated booleans accept true, false or null, nothing else', () => {
    const d = fresh();
    d.families[0].fansFieldReplaceable = null;
    d.families[0].power.redundancy.supported = null;
    assert.deepEqual(errorsOf(d), []);
    d.families[0].fansFieldReplaceable = 'no';
    assert.ok(has(errorsOf(d), /schema: \/fansFieldReplaceable must be boolean or null/));
  });
  test('the schema is used even when the caller does not pass it', () => {
    const d = loadData();
    delete d.families[0].models[0].forwardingMpps;
    assert.ok(has(validate(d).errors, /missing required property "forwardingMpps"/));
  });
  test('an unsupported schema keyword fails loudly instead of being ignored', () => {
    const d = fresh();
    d.schema = structuredClone(d.schema);
    d.schema.properties.id.format = 'slug';
    assert.throws(() => validate(d), /keyword "format" .* is not enforced/);
  });
  test('accessory part with a bad category', () => {
    const d = fresh();
    d.accessories[0].parts[0].category = 'cable';
    assert.ok(has(errorsOf(d), /category must be one of/));
  });
  test('transceiver without a reach', () => {
    const d = fresh();
    const p = d.accessories.flatMap(a => a.parts).find(x => x.category === 'transceiver');
    delete p.reach;
    assert.ok(has(errorsOf(d), /transceiver needs reach/));
  });
  test('opticsMatrixUrl that is not a single https URL', () => {
    for (const bad of ['https://hpe.com/networking/support (Aruba Switch Transceiver Guide)', 'http://example.com/optics', 'not a url', 'https://']) {
      const d = fresh();
      d.accessories[0].opticsMatrixUrl = bad;
      assert.ok(has(errorsOf(d), /opticsMatrixUrl must be a valid https URL with no spaces/), bad);
    }
  });
  test('source url and lifecycle announcementUrl must be valid https URLs', () => {
    const d = fresh();
    const k = Object.keys(d.sources)[0];
    d.sources[k].url = 'https://www.example.com/a datasheet.pdf';
    d.families[0].lifecycle = { status: 'current', announcementUrl: 'www.example.com/eol' };
    const errs = errorsOf(d);
    assert.ok(has(errs, new RegExp(`source ${k}: url must be a valid https URL`)));
    assert.ok(has(errs, /lifecycle.announcementUrl must be a valid https URL/));
  });
  test('data date older than the newest source is a warning', () => {
    const d = fresh();
    d.updated = '2000-01-01';
    assert.ok(has(validate(d).warnings, /data\/index.json: updated \(2000-01-01\) is older/));
  });
});

describe('validateAccessoryImages', () => {
  const realFile = path.join(ROOT, 'data', 'accessory-images.json');
  const real = () => JSON.parse(fs.readFileSync(realFile, 'utf8'));
  const run = man => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-img-'));
    const f = path.join(dir, 'accessory-images.json');
    fs.writeFileSync(f, JSON.stringify(man));
    try { return validateAccessoryImages(loadData(), f); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };

  test('the real manifest has no errors and covers every SKU', () => {
    const r = validateAccessoryImages(loadData());
    assert.deepEqual(r.errors, []);
    const skus = new Set(loadData().accessories.flatMap(a => a.parts.map(p => a.vendor + '\0' + p.sku)));
    assert.equal(r.counts.images + r.counts.missing, skus.size);
  });
  test('SKU that is not in the catalog', () => {
    const m = real(); m.images[0].sku = 'NOT-A-REAL-SKU';
    assert.ok(has(run(m).errors, /SKU "NOT-A-REAL-SKU" is not in/));
  });
  test('source on a non-vendor domain', () => {
    const m = real(); m.images[0].source_page_url = 'https://www.example-reseller.com/p/1';
    assert.ok(has(run(m).errors, /is not a vendor domain/));
  });
  test("source on another vendor's domain is an error", () => {
    const m = real();
    const e = m.images.find(x => x.vendor !== 'Arista');
    e.source_page_url = 'https://www.arista.com/en/products/transceivers-cables';
    assert.ok(has(run(m).errors, new RegExp(`host "www.arista.com" is not one of ${e.vendor}'s own domains`)));
  });
  test('source that is not https', () => {
    const m = real(); m.images[0].source_page_url = m.images[0].source_page_url.replace('https://', 'http://');
    assert.ok(has(run(m).errors, /must be https/));
  });
  test('catalog SKU missing from both lists', () => {
    const m = real(); const gone = m.missing.pop();
    assert.ok(has(run(m).errors, new RegExp(`${gone.sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is in neither images nor missing`)));
  });
  test('SKU listed twice', () => {
    const m = real(); m.missing.push(structuredClone(m.missing[0]));
    assert.ok(has(run(m).errors, /is already listed/));
  });
  test('image file that does not exist', () => {
    const m = real(); m.images[0].file = 'images/accessories/cisco/does-not-exist.jpg';
    assert.ok(has(run(m).errors, /does not exist/));
  });
  test('field the schema does not declare is a warning', () => {
    const m = real(); m.images[0].captoin_note = 'typo';
    assert.ok(has(run(m).warnings, /property "captoin_note" not declared/));
  });
});

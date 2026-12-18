import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* fileURLToPath decodes %20 and handles Windows drive letters, which URL.pathname does not. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', p), 'utf8'));

/* Builds dist/index.html from the template: inlines src/sizer.js as a classic script (its
   `export` keywords stripped, so its top-level declarations become page globals) and the data
   as JSON. Function replacers keep `$&`-style sequences in the inputs from being expanded. */
export function assembleHtml(tpl, data, sizerSrc = fs.readFileSync(path.join(ROOT, 'src', 'sizer.js'), 'utf8'),
  usageSrc = fs.readFileSync(path.join(ROOT, 'src', 'usage.js'), 'utf8'),
  searchSrc = ['search-core.js', 'search-switch.js'].map(f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n')) {
  if (!tpl.includes('/*__DATA__*/null')) throw new Error('Data placeholder missing from src/index.html');
  if (!tpl.includes('/*__SIZER__*/')) throw new Error('Sizer placeholder missing from src/index.html');
  if (/^\s*import\s/m.test(sizerSrc)) throw new Error('src/sizer.js must not import anything; it is inlined as a classic script');
  const sizer = sizerSrc.replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, '');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  /* GoatCounter helper (src/usage.js, shared with the AP and antenna sites); optional so small test templates work. */
  if (/<\/script/i.test(usageSrc)) throw new Error('src/usage.js must not contain "</script"; it is inlined into the page');
  /* Plain-language search (src/search-core.js + src/search-switch.js); optional like usage.js. */
  if (/^\s*import\s/m.test(searchSrc)) throw new Error('src/search-*.js must not import anything; they are inlined as classic scripts');
  if (/<\/script/i.test(searchSrc)) throw new Error('src/search-*.js must not contain "</script"; they are inlined into the page');
  const search = searchSrc.replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, '');
  return tpl.replace('/*__USAGE__*/', () => usageSrc).replace('/*__SIZER__*/', () => sizer).replace('/*__SEARCH__*/', () => search).replace('/*__DATA__*/null', () => json);
}

export function loadData() {
  const index = read('index.json');
  return {
    updated: index.updated,
    sources: read('sources.json'),
    uplinks: read('uplinks.json'),
    families: index.families.map(p => {
      const f = read(p);
      /* Path slug (e.g. cisco-nexus) so accessories resolve even when display vendor is shared (Cisco). */
      f.vendorSlug = p.split('/')[1] || '';
      return f;
    }),
    accessories: (index.accessories || []).map(p => {
      const a = read(p);
      a.id = p.replace(/^accessories\//, '').replace(/\.json$/, '');
      return a;
    }),
  };
}

/* Allowed values (speeds, media, form factors, enums) live only in data/schema.json; see checkSchema(). */
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
/* Every URL in the data ends up as an href, so it must be a single absolute https URL: no spaces,
   no trailing labels such as "(Transceiver Guide)", and a real host. */
export const isHttpsUrl = u => {
  if (typeof u !== 'string' || !u || /\s/.test(u)) return false;
  try { const x = new URL(u); return x.protocol === 'https:' && !!x.hostname; } catch { return false; }
};
const URL_RULE = 'must be a valid https URL with no spaces';

/* ---------- JSON Schema enforcement ----------
   A small JSON Schema (2020-12 subset) checker, so data/schema.json is the single source of truth for
   required properties, types, enums and constraints without adding dependencies. It supports exactly the
   keywords below; any other keyword in the schema throws, so the schema cannot silently ask for a rule
   that is not enforced. Undeclared properties are reported separately, as warnings (see validate()). */
const ANNOTATIONS = new Set(['$schema', '$id', 'title', 'description', '$defs', '$comment', 'default', 'examples']);
const KEYWORDS = new Set(['type', 'enum', 'const', 'required', 'properties', 'items', '$ref', 'pattern', 'minimum', 'maximum',
  'exclusiveMinimum', 'exclusiveMaximum', 'minItems', 'maxItems', 'minLength', 'maxLength', 'uniqueItems']);
const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
const matchesType = (v, t) => t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeOf(v) === t;
const show = v => JSON.stringify(v);

export function checkSchema(schema, value, at = '', root = schema, errors = []) {
  if (schema === true || schema === undefined) return errors;
  if (schema.$ref !== undefined) {
    const m = /^#\/\$defs\/([^/]+)$/.exec(schema.$ref);
    if (!m || !root.$defs?.[m[1]]) throw new Error(`schema: unsupported or unknown $ref "${schema.$ref}"`);
    checkSchema(root.$defs[m[1]], value, at, root, errors);
  }
  for (const k of Object.keys(schema))
    if (!KEYWORDS.has(k) && !ANNOTATIONS.has(k)) throw new Error(`schema: keyword "${k}" at ${at || '/'} is not enforced by scripts/lib.mjs checkSchema()`);
  const where = at || '(root)';
  if (schema.type !== undefined) {
    const types = [].concat(schema.type);
    if (!types.some(t => matchesType(value, t))) { errors.push(`${where} must be ${types.join(' or ')} (got ${show(value)})`); return errors; }
  }
  if (schema.enum && !schema.enum.some(e => e === value)) errors.push(`${where} must be one of ${schema.enum.map(show).join(', ')} (got ${show(value)})`);
  if ('const' in schema && schema.const !== value) errors.push(`${where} must be ${show(schema.const)}`);
  if (typeof value === 'string') {
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${where} must match ${schema.pattern} (got ${show(value)})`);
    if (schema.minLength !== undefined && [...value].length < schema.minLength) errors.push(`${where} must be at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) errors.push(`${where} must be at most ${schema.maxLength} characters`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && !(value >= schema.minimum)) errors.push(`${where} must be >= ${schema.minimum} (got ${value})`);
    if (schema.maximum !== undefined && !(value <= schema.maximum)) errors.push(`${where} must be <= ${schema.maximum} (got ${value})`);
    if (schema.exclusiveMinimum !== undefined && !(value > schema.exclusiveMinimum)) errors.push(`${where} must be > ${schema.exclusiveMinimum} (got ${value})`);
    if (schema.exclusiveMaximum !== undefined && !(value < schema.exclusiveMaximum)) errors.push(`${where} must be < ${schema.exclusiveMaximum} (got ${value})`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${where} must have at least ${schema.minItems} item${schema.minItems === 1 ? '' : 's'}`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${where} must have at most ${schema.maxItems} items`);
    if (schema.uniqueItems && new Set(value.map(show)).size !== value.length) errors.push(`${where} must not repeat items`);
    if (schema.items !== undefined) value.forEach((v, i) => checkSchema(schema.items, v, `${at}/${i}`, root, errors));
  }
  if (typeOf(value) === 'object') {
    for (const k of schema.required || []) if (!(k in value)) errors.push(`${where} is missing required property "${k}"`);
    for (const [k, sub] of Object.entries(schema.properties || {})) if (k in value) checkSchema(sub, value[k], `${at}/${k}`, root, errors);
  }
  return errors;
}

/* Loaded once for validate() when the caller does not pass data.schema. */
let repoSchema;
const familySchema = () => repoSchema ??= read('schema.json');

export function validate(data, today = new Date().toISOString().slice(0, 10)) {
  const errors = [], warnings = [];
  const skus = new Set(), ids = new Set();
  const replacements = [];
  /* Schema first: every required property, type (integer vs number), enum and constraint in data/schema.json.
     The hand-written checks below cover rules a schema cannot express (references, cross-field rules). */
  const S = data.schema || familySchema();
  for (const f of data.families) {
    const label = f.vendorSlug ? `families/${f.vendorSlug}/${f.id}` : `family ${f.id}`;
    for (const e of checkSchema(S, f)) errors.push(`${label}: schema: ${e}`);
  }
  for (const a of data.accessories || [])
    for (const e of checkSchema({ $ref: '#/$defs/accessoryCatalog' }, a, '', S)) errors.push(`accessories/${a.id || a.vendor}: schema: ${e}`);

  /* Lifecycle and rugged fields are allowed on a family (as a default) and on a model (overriding it). */
  const checkLifecycle = (at, lc) => {
    if (!lc) return;
    for (const k of ['endOfSaleDate', 'endOfSupportDate'])
      if (lc[k] !== undefined && !isDate(lc[k])) errors.push(`${at}: lifecycle.${k} must be a YYYY-MM-DD date`);
    if (lc.status !== 'current' && !lc.endOfSaleDate) errors.push(`${at}: lifecycle.status ${lc.status} needs endOfSaleDate`);
    if (lc.status === 'current' && isDate(lc.endOfSaleDate || '') && lc.endOfSaleDate < today)
      warnings.push(`${at}: lifecycle.status is current but endOfSaleDate ${lc.endOfSaleDate} has passed`);
    if (lc.announcementUrl !== undefined && !isHttpsUrl(lc.announcementUrl)) errors.push(`${at}: lifecycle.announcementUrl ${URL_RULE}`);
    for (const r of lc.replacement || []) replacements.push([at, r]);
  };
  const checkRugged = (at, o) => {
    if (o.operatingTempC && !(o.operatingTempC.min < o.operatingTempC.max))
      errors.push(`${at}: operatingTempC.min must be less than max`);
  };
  const checkLimitation = (at, o, flagged) => {
    if (o.modelingLimitation === undefined) return;
    if (o.modelingLimitation === true && !flagged) errors.push(`${at}: modelingLimitation is set but nothing is flagged`);
    else if (o.modelingLimitation && !o.verifyNote) errors.push(`${at}: modelingLimitation needs a verifyNote describing the limitation`);
  };
  for (const [k, src] of Object.entries(data.sources))
    if (src.language && src.language !== 'en') warnings.push(`source ${k}: not in English (${src.language}); add an English primary source and flag values that only appear here`);
  for (const f of data.families) {
    const at = `family ${f.id}`;
    if (ids.has(f.id)) errors.push(`${at}: duplicate family id`);
    ids.add(f.id);
    if (!data.sources[f.source]) errors.push(`${at}: unknown source "${f.source}"`);
    for (const k of f.additionalSources || [])
      if (!data.sources[k]) errors.push(`${at}: unknown additionalSources entry "${k}"`);
    if ((f.verify || []).length && !f.verifyNote) warnings.push(`${at}: flagged for verification without a verifyNote`);
    checkLimitation(at, f, (f.verify || []).length);
    checkLifecycle(at, f.lifecycle);
    checkRugged(at, f);
    for (const m of f.models || []) {
      const mt = `${m.sku} (${f.id})`;
      if (skus.has(m.sku)) errors.push(`${mt}: duplicate SKU`);
      skus.add(m.sku);
      if (m.source && !data.sources[m.source]) errors.push(`${mt}: unknown source "${m.source}"`);
      if (m.uplinks !== undefined && m.uplinks !== null) {
        if (!data.uplinks[m.uplinks]) errors.push(`${mt}: unknown uplink key "${m.uplinks}"`);
      }
      const access = m.accessPorts || [];
      const fabric = m.fabricPorts || [];
      if (!access.length && !fabric.length) errors.push(`model ${m.sku}: needs at least one port (accessPorts or fabricPorts)`);
      let cap = 0;
      for (const p of access) {
        if (p.media === 'sfp' && p.poeWatts > 0) errors.push(`${mt}: SFP ports cannot carry PoE`);
        cap += p.count * p.poeWatts;
      }
      const hasPoe = cap > 0, hasBudget = (m.poeBudgets || []).length > 0;
      if (hasPoe && !hasBudget) errors.push(`${mt}: PoE ports but no poeBudgets`);
      if (!hasPoe && hasBudget) errors.push(`${mt}: poeBudgets but no PoE ports`);
      for (const b of m.poeBudgets || []) {
        if (b.watts > cap) warnings.push(`${mt}: "${b.config}" ${b.watts}W exceeds port capacity ${cap}W (ports x per-port max); the sizer uses ${cap}W`);
      }
      if (m.switchingGbps === null) warnings.push(`${mt}: switchingGbps not published (null)`);
      const flagged = (m.verify || []).length || (m.poeBudgets || []).some(b => b.verify);
      if (flagged && !m.verifyNote) warnings.push(`${mt}: flagged for verification without a verifyNote`);
      checkLimitation(mt, m, flagged);
      checkLifecycle(mt, m.lifecycle);
      checkRugged(mt, m);
    }
  }
  for (const [at, r] of replacements)
    if (!skus.has(r) && !ids.has(r)) warnings.push(`${at}: lifecycle.replacement "${r}" is not a SKU or family id in the dataset`);

  const accIds = new Set();
  let accParts = 0;
  for (const a of data.accessories || []) {
    const at = `accessories ${a.id || a.vendor || '?'}`;
    if (!a.id) errors.push(`${at}: missing id`);
    else if (accIds.has(a.id)) errors.push(`${at}: duplicate accessories id`);
    else accIds.add(a.id);
    if (a.source && !data.sources[a.source]) errors.push(`${at}: unknown source "${a.source}"`);
    if (a.opticsMatrixUrl !== undefined && !isHttpsUrl(a.opticsMatrixUrl)) errors.push(`${at}: opticsMatrixUrl ${URL_RULE} (got "${a.opticsMatrixUrl}")`);
    const partKeys = new Set();
    for (const p of a.parts || []) {
      const pt = `${at} ${p.sku || '(no sku)'}`;
      if (p.sku) {
        const key = p.sku + '\0' + (p.category || '');
        if (partKeys.has(key)) errors.push(`${pt}: duplicate SKU+category in this vendor file`);
        else partKeys.add(key);
      }
      if (Array.isArray(p.appliesTo))
        for (const fid of p.appliesTo) if (typeof fid === 'string' && fid && !ids.has(fid)) errors.push(`${pt}: appliesTo unknown family id "${fid}"`);
      if (p.category === 'transceiver' && p.reach === undefined) errors.push(`${pt}: transceiver needs reach`);
      accParts++;
    }
  }

  /* Housekeeping: sources and uplink sets nobody references, sources with no retrieval date,
     and properties that data/schema.json does not declare (a typo, or a field that needs documenting). */
  const usedSrc = new Set(), usedUp = new Set();
  for (const f of data.families) {
    usedSrc.add(f.source); (f.additionalSources || []).forEach(k => usedSrc.add(k));
    for (const m of f.models || []) { if (m.source) usedSrc.add(m.source); if (m.uplinks) usedUp.add(m.uplinks); }
  }
  for (const a of data.accessories || []) usedSrc.add(a.source);
  for (const [k, src] of Object.entries(data.sources)) {
    if (!isHttpsUrl(src.url)) errors.push(`source ${k}: url ${URL_RULE} (got "${src.url}")`);
    if (!usedSrc.has(k)) warnings.push(`source ${k}: not referenced by any family, model, or accessory catalog`);
    if (!src.retrieved) warnings.push(`source ${k}: no retrieved date`);
    else if (!isDate(src.retrieved)) errors.push(`source ${k}: retrieved must be a YYYY-MM-DD date`);
  }
  for (const k of Object.keys(data.uplinks)) if (!usedUp.has(k)) warnings.push(`uplinks ${k}: not referenced by any model`);
  /* The data date shown on the site should move whenever a source is re-checked. */
  const newest = Object.values(data.sources).map(s => s.retrieved).filter(isDate).sort().pop();
  if (!isDate(data.updated || '')) errors.push('data/index.json: updated must be a YYYY-MM-DD date');
  else if (newest && data.updated < newest) warnings.push(`data/index.json: updated (${data.updated}) is older than the newest source retrieved date (${newest}); bump it`);
  {
    const props = d => new Set(Object.keys(d?.properties || {}));
    const famP = props(S), modP = props(S.$defs.model), accP = props(S.$defs.accessoryCatalog), partP = props(S.$defs.accessoryPart);
    const undeclared = new Map();
    const note = (where, o, allowed, extra = []) => { for (const k of Object.keys(o)) if (!allowed.has(k) && !extra.includes(k)) undeclared.set(`${where}.${k}`, (undeclared.get(`${where}.${k}`) || 0) + 1); };
    for (const f of data.families) { note('family', f, famP, ['vendorSlug']); for (const m of f.models || []) note('model', m, modP); }
    for (const a of data.accessories || []) { note('accessory catalog', a, accP, ['id']); for (const p of a.parts || []) note('accessory part', p, partP); }
    for (const [k, n] of undeclared) warnings.push(`${k}: property not declared in data/schema.json (${n} file${n > 1 ? 's' : ''})`);
  }

  return { errors, warnings, families: data.families.length, models: skus.size, accessories: (data.accessories || []).length, accessoryParts: accParts };
}

/* Accessory product images: data/accessory-images.json lists every catalog SKU once, either with a
   vendor-hosted image under src/assets/ or in "missing" with the reason. Kept out of loadData() so the
   manifest does not ship inside index.html. */
const IMG_TYPES = ['photo', 'drawing'];
const IMG_MAX_BYTES = 300 * 1024;
const hostOf = u => { try { return new URL(String(u).trim().split(/\s/)[0]).hostname.toLowerCase(); } catch { return null; } };
/* An allowed host also admits its siblings on the same vendor domain when it is the bare or www host
   (www.cisco.com admits tmgmatrix.cisco.com), but not when it is a shared platform host. */
function hostAllowed(host, allowed) {
  if (!host) return false;
  for (const a of allowed) {
    if (host === a) return true;
    const base = a.replace(/^www\./, '');
    if ((a.startsWith('www.') || a.split('.').length === 2) && (host === base || host.endsWith('.' + base))) return true;
  }
  return false;
}

export function validateAccessoryImages(data, file = path.join(ROOT, 'data', 'accessory-images.json')) {
  const errors = [], warnings = [];
  const counts = { images: 0, missing: 0, files: 0 };
  if (!fs.existsSync(file)) return { errors, warnings, counts, skipped: true };
  let man;
  try { man = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { errors.push(`accessory-images: not valid JSON (${e.message})`); return { errors, warnings, counts }; }
  const at = 'accessory-images';
  /* Fields that data/accessory-images.schema.json does not declare are probably typos. */
  const schemaFile = path.join(ROOT, 'data', 'accessory-images.schema.json');
  if (fs.existsSync(schemaFile)) {
    const S = JSON.parse(fs.readFileSync(schemaFile, 'utf8'));
    const keys = d => new Set(Object.keys(d?.properties || {}));
    const check = (where, o, allowed) => { for (const k of Object.keys(o || {})) if (!allowed.has(k)) warnings.push(`${where}: property "${k}" not declared in data/accessory-images.schema.json`); };
    check(at, man, keys(S));
    (man.images || []).forEach((e, i) => check(`${at} images[${i}]`, e, keys(S.$defs?.image)));
    (man.missing || []).forEach((e, i) => check(`${at} missing[${i}]`, e, keys(S.$defs?.missing)));
  }
  if (!isDate(man.retrieved || '')) errors.push(`${at}: retrieved must be a YYYY-MM-DD date`);
  if (!man.sourcing_rule) errors.push(`${at}: missing sourcing_rule`);
  if (!Array.isArray(man.images) || !Array.isArray(man.missing)) {
    errors.push(`${at}: images and missing must both be arrays`);
    return { errors, warnings, counts };
  }

  /* Catalog SKUs per vendor, and the domains each vendor's catalog and families cite. */
  const catalogs = new Map();
  const allowed = new Set();
  const vendorHosts = new Map();
  for (const a of data.accessories || []) {
    const hosts = new Set([hostOf(a.opticsMatrixUrl), hostOf(data.sources[a.source]?.url)].filter(Boolean));
    for (const f of data.families) if (f.vendorSlug === a.id)
      for (const k of [f.source, ...(f.additionalSources || []), ...(f.models || []).map(m => m.source)])
        if (k && data.sources[k]) hosts.add(hostOf(data.sources[k].url));
    catalogs.set(a.vendor, { id: a.id, skus: new Set((a.parts || []).map(p => p.sku)) });
    vendorHosts.set(a.vendor, hosts);
    hosts.forEach(h => h && allowed.add(h));
  }
  for (const s of Object.values(data.sources)) { const h = hostOf(s.url); if (h) allowed.add(h); }

  const seen = new Map();
  const mark = (where, vendor, sku) => {
    const key = vendor + '\0' + sku;
    if (seen.has(key)) errors.push(`${where}: ${vendor} ${sku} is already listed in ${seen.get(key)}`);
    else seen.set(key, where.split(' ')[1]);
  };
  const known = (where, e) => {
    const c = catalogs.get(e.vendor);
    if (!c) { errors.push(`${where}: unknown vendor "${e.vendor}" (must match an accessories catalog vendor exactly)`); return null; }
    if (!c.skus.has(e.sku)) errors.push(`${where}: SKU "${e.sku}" is not in the ${e.vendor} catalog`);
    return c;
  };

  const files = new Set();
  man.images.forEach((e, i) => {
    const where = `${at} images[${i}] ${e.vendor || '?'} ${e.sku || '?'}`;
    for (const k of ['vendor', 'sku', 'file', 'image_type', 'source_page_url', 'source_detail', 'retrieved'])
      if (!e[k]) errors.push(`${where}: missing ${k}`);
    const c = known(where, e);
    mark(`${at} images`, e.vendor, e.sku);
    if (e.image_type && !IMG_TYPES.includes(e.image_type)) errors.push(`${where}: image_type must be one of ${IMG_TYPES.join(', ')}`);
    if (e.retrieved && !isDate(e.retrieved)) errors.push(`${where}: retrieved must be a YYYY-MM-DD date`);
    if (e.file) {
      if (!/^images\/accessories\/[a-z0-9-]+\/[a-z0-9-]+\.(jpg|png)$/.test(e.file))
        errors.push(`${where}: file must look like images/accessories/<vendor-slug>/<sku-slug>.jpg (or .png)`);
      else if (![...catalogs.values()].some(k => e.file.startsWith(`images/accessories/${k.id}/`)))
        warnings.push(`${where}: file is not under a catalog's folder (${e.file})`);
      const p = path.join(ROOT, 'src', 'assets', e.file);
      if (!fs.existsSync(p)) errors.push(`${where}: file src/assets/${e.file} does not exist`);
      else {
        const size = fs.statSync(p).size;
        if (size > IMG_MAX_BYTES) errors.push(`${where}: src/assets/${e.file} is ${Math.round(size / 1024)} KB (limit ${IMG_MAX_BYTES / 1024} KB)`);
        files.add(e.file);
      }
    }
    if (e.source_page_url) {
      const u = String(e.source_page_url);
      const h = hostOf(u);
      if (!u.startsWith('https://')) errors.push(`${where}: source_page_url must be https`);
      else if (!isHttpsUrl(u)) errors.push(`${where}: source_page_url ${URL_RULE}`);
      if (!hostAllowed(h, allowed)) errors.push(`${where}: source_page_url host "${h}" is not a vendor domain from data/sources.json or an opticsMatrixUrl`);
      /* CONTRIBUTING: vendor sources only, on that vendor's own domain. Another vendor's domain is an error. */
      else if (c && !hostAllowed(h, vendorHosts.get(e.vendor) || new Set())) errors.push(`${where}: source_page_url host "${h}" is not one of ${e.vendor}'s own domains (from its catalog's source and opticsMatrixUrl, and its families' sources)`);
    }
    counts.images++;
  });
  man.missing.forEach((e, i) => {
    const where = `${at} missing[${i}] ${e.vendor || '?'} ${e.sku || '?'}`;
    if (!e.vendor || !e.sku) errors.push(`${where}: missing vendor or sku`);
    if (!e.reason) errors.push(`${where}: missing reason`);
    known(where, e);
    mark(`${at} missing`, e.vendor, e.sku);
    counts.missing++;
  });
  for (const [vendor, c] of catalogs)
    for (const sku of c.skus)
      if (!seen.has(vendor + '\0' + sku)) errors.push(`${at}: ${vendor} ${sku} is in neither images nor missing`);

  /* Files on disk that no manifest entry points at. */
  const dir = path.join(ROOT, 'src', 'assets', 'images', 'accessories');
  if (fs.existsSync(dir))
    for (const v of fs.readdirSync(dir))
      for (const f of fs.readdirSync(path.join(dir, v))) {
        const rel = `images/accessories/${v}/${f}`;
        if (!files.has(rel)) warnings.push(`${at}: src/assets/${rel} is not referenced by any image entry`);
      }
  counts.files = files.size;
  return { errors, warnings, counts };
}

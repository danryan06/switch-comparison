/* Plain-language search: shared core. SEARCH_CORE_VERSION 2.

   The same core runs on the AP, switch and antenna sites; each site adds its own rules file
   saying which phrases mean what (src/search-switch.js here). Keep this file identical across
   the three sites and bump the version when it changes, so a copy that drifted is easy to spot.

   It runs in the browser only: no server, no AI. parseQuery() walks the site's rules over the
   lower-cased text. Each match becomes a criterion with the span of text it came from (so the
   page can show it as a chip and remove it), and is blanked out so later rules never read the
   same words twice. Leftover words that look like model names narrow by model; the rest are
   reported as not used instead of being silently dropped.

   One file works everywhere: it defines a single global, SearchCore, inside an IIFE so none of
   its helpers can clash with a page's own names. A page loads it with a plain <script> (or a
   build inlines it); Node code require()s it (CommonJS) or runs it with vm.runInThisContext and
   reads SearchCore (ES-module test suites). It must not import anything. */

const SearchCore = (() => {
  'use strict';

  const SEARCH_CORE_VERSION = 2;

  const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /* "at least 24", "24+", "over 740", "under 10", "8 or more", "up to 12". Rules put NUM_BEFORE in
     front of a number and NUM_AFTER behind it; numOp() reads the two groups back as ge / le / null. */
  const NUM_BEFORE = '(?:(at\\s+least|min(?:imum)?|>=?|over|more\\s+than|greater\\s+than|above|under|less\\s+than|fewer\\s+than|below|max(?:imum)?|up\\s+to|<=?|no\\s+more\\s+than)\\s*)?';
  const NUM_AFTER = '(?:\\s*(\\+|or\\s+more|or\\s+greater|or\\s+higher|or\\s+better|or\\s+above|plus|or\\s+less|or\\s+fewer|or\\s+lower|or\\s+under|max))?';
  function numOp(before, after) {
    const b = String(before || '').replace(/\s+/g, ' ');
    const a = String(after || '').replace(/\s+/g, ' ');
    if (/^(at least|min|minimum|>|>=|over|more than|greater than|above)$/.test(b) || /^(\+|or more|or greater|or higher|or better|or above|plus)$/.test(a)) return 'ge';
    if (/^(under|less than|fewer than|below|max|maximum|up to|<|<=|no more than)$/.test(b) || /^(or less|or fewer|or lower|or under|max)$/.test(a)) return 'le';
    return null;
  }
  const numOk = (value, op, n) => op === 'ge' ? value >= n : op === 'le' ? value <= n : value === n;
  const opWords = (op, n, unit = '') => op === 'ge' ? `${n}${unit} or more` : op === 'le' ? `${n}${unit} or less` : `${n}${unit}`;

  const normModel = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  /* A number on its own matches a run of digits in a name ("735" finds AP-735 but not X7-35X);
     a pattern from family() is tested as is; anything else matches the name with punctuation
     and spaces removed ("ap735" finds "AP-735"). */
  function modelHas(name, term) {
    if (term instanceof RegExp) return term.test(String(name || ''));
    if (/^\d+$/.test(term)) return (String(name || '').match(/\d+/g) || []).some(run => run.includes(term));
    return normModel(name).includes(term);
  }

  /* "AP-7XX", "C9300-48*", "9xxx": trailing x's after a digit are one digit each, * is any
     characters up to the end of the word. Matched from the start of a word in the name, with an
     optional space or hyphen between any two characters. */
  function family(raw) {
    const m = String(raw).toLowerCase().replace(/[\s-]/g, '').match(/^([a-z]*\d[a-z0-9]*?)(x+|\*)$/);
    if (!m) return null;
    const join = s => s.split('').map(reEsc).join('[\\s-]?');
    const tail = m[2] === '*' ? '[a-z0-9-]*' : m[2].split('').map(() => '[\\s-]?\\d').join('') + '(?!\\d)';
    return new RegExp('(?<![a-z0-9])' + join(m[1]) + tail, 'i');
  }

  /* text -> { criteria: [{kind, value, label, start, end}], models: [{term, label, start, end}],
               ignored: [{text, start, end}], recognized }
     opts.rules: [{ re: /.../g, make: match => criterion | null | {kind:'noop'} }], run in order.
     opts.stopwords: Set of filler words that are dropped quietly.
     opts.modelNames: names a leftover word can narrow to (SKUs, family names).
     opts.modelWords: optional Set of whole words that count as model words without a digit.
     opts.skuNames: optional SKUs; a word that starts one is taken as a model before any rule runs. */
  function parseQuery(text, opts) {
    const original = String(text || '');
    let work = original.toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/\u00d7/g, 'x');
    const criteria = [];
    const names = opts.modelNames || [];
    const models = [];
    // SKUs first, before any rule can read their digits as specs: a word with 3+ digits in a row
    // that starts a SKU ("C9300-48P", "EX4100", "5420F-24S"), or a family pattern with a head of
    // 3+ characters ("C9300-48*", "AP7XX"). Short ones like "4x" or "48p" are left to the rules.
    const skus = (opts.skuNames || []).map(normModel);
    const tokRe = /[a-z0-9][a-z0-9.+*/-]*/g;
    let t;
    while ((t = tokRe.exec(work))) {
      const raw = t[0].replace(/[./-]+$/, '');
      const n = normModel(raw);
      let term = null;
      if (/\d{3}/.test(n) && !/[.*]/.test(raw) && skus.some(sku => sku.startsWith(n))) term = n;
      else {
        const head = raw.replace(/[\s-]/g, '').match(/^(.+?)(x+|\*)$/);
        const fam = head && head[1].length >= 3 ? family(raw) : null;
        if (fam && names.some(name => fam.test(name))) term = fam;
      }
      if (!term) continue;
      const span = { start: t.index, end: t.index + raw.length };
      const typed = original.slice(span.start, span.end);
      models.push(Object.assign({ term, label: term instanceof RegExp ? `Model family "${typed}"` : `Model contains "${typed}"` }, span));
      work = work.slice(0, span.start) + ' '.repeat(raw.length) + work.slice(span.end);
    }
    for (const rule of opts.rules) {
      rule.re.lastIndex = 0;
      const hits = [];
      let m;
      while ((m = rule.re.exec(work))) {
        if (!m[0]) { rule.re.lastIndex++; continue; }
        const made = rule.make(m);
        if (!made) continue;
        // A rule may skip leading words it only used as context: { ..., skip: n } drops n characters.
        [].concat(made).forEach(c => hits.push(Object.assign({ start: m.index + (c.skip || 0), end: m.index + m[0].length }, c)));
      }
      hits.forEach(c => {
        work = work.slice(0, c.start) + ' '.repeat(c.end - c.start) + work.slice(c.end);
        delete c.skip;
        if (c.kind !== 'noop') criteria.push(c);
      });
    }

    const modelWords = opts.modelWords || new Set();
    const stop = opts.stopwords || new Set();
    const ignored = [];
    const wordRe = /[a-z0-9][a-z0-9.+*/-]*/g;
    let w;
    while ((w = wordRe.exec(work))) {
      const raw = w[0].replace(/[./-]+$/, '');
      if (!raw || stop.has(raw)) continue;
      const span = { start: w.index, end: w.index + raw.length };
      const typed = original.slice(span.start, span.end);
      const n = normModel(raw);
      // Decimals like "5.4" are versions, not models; * always means a family.
      const literal = !/[.*]/.test(raw) && n && /\d/.test(n) && names.some(name => modelHas(name, n)) ? n
        : (modelWords.has(raw) ? n : '');
      if (literal) { models.push(Object.assign({ term: literal, label: `Model contains "${typed}"` }, span)); continue; }
      const wild = family(raw);
      if (wild && names.some(name => wild.test(name))) { models.push(Object.assign({ term: wild, label: `Model family "${typed}"` }, span)); continue; }
      ignored.push(Object.assign({ text: typed }, span));
    }
    // "not MS130", "except C9300-48P": a negation word right before a model term excludes it.
    models.forEach(m => {
      const before = original.slice(0, m.start).match(/\b(not|no|non|except|excluding|exclude|without)[\s-]+$/i);
      if (!before) return;
      m.exclude = true;
      m.start -= before[0].length;
      m.label = 'Not ' + m.label.replace(/^Model contains /, 'model ').replace(/^Model family /, 'family ');
      const i = ignored.findIndex(w => w.start === m.start);
      if (i >= 0) ignored.splice(i, 1);
    });
    criteria.sort((a, b) => a.start - b.start);
    // The same thing said twice ("dual slant ±45") is one chip; its x removes both phrases.
    for (let i = criteria.length - 1; i > 0; i--) {
      const first = criteria.findIndex(c => c.kind === criteria[i].kind && c.label === criteria[i].label);
      if (first < i) {
        const keep = criteria[first];
        keep.also = (keep.also || []).concat([[criteria[i].start, criteria[i].end]], criteria[i].also || []);
        criteria.splice(i, 1);
      }
    }
    models.sort((a, b) => a.start - b.start);
    return { criteria, models, ignored, recognized: criteria.length > 0 || models.length > 0 };
  }

  /* Model words all have to match ("Pro Max 24"); families are alternatives ("C9300-48* or MS250-48*");
     excluded terms ("not MS130") must not match. */
  function modelMatcher(models) {
    const inc = models.filter(m => !m.exclude).map(m => m.term);
    const out = models.filter(m => m.exclude).map(m => m.term);
    const words = inc.filter(t => !(t instanceof RegExp));
    const fams = inc.filter(t => t instanceof RegExp);
    return names => {
      const any = t => names.some(name => modelHas(name, t));
      return words.every(any) && (!fams.length || fams.some(any)) && !out.some(any);
    };
  }

    /* Remove the words behind one chip; `also` lists more [start, end] spans for a chip that
     stands for the same thing said twice. Spans are cut from the end so earlier ones stay put. */
  function removeSpan(text, start, end, also) {
    const spans = [[start, end]].concat(also || []).sort((a, b) => b[0] - a[0]);
    let out = String(text);
    spans.forEach(([a, b]) => { out = out.slice(0, a) + ' ' + out.slice(b); });
    return out
      .replace(/\s{2,}/g, ' ')
      .replace(/^\s*(?:,|and|or|with)\s+/i, '')
      .replace(/\s+(?:,|and|or|with)\s*$/i, '')
      .trim();
  }

  /* Chips for what was understood, then the words that were not used. Each chip's x calls
     onRemove(start, end, also); pass all three to removeSpan. Builds DOM only; the page
     decides where the box sits. */
  function renderSearchChips(box, parsed, onRemove) {
    if (!box) return;
    box.textContent = '';
    if (!parsed || !parsed.recognized) { box.hidden = true; return; }
    box.hidden = false;
    const chip = (label, start, end, cls, also) => {
      const el = document.createElement('span');
      el.className = 'sq-chip' + (cls ? ' ' + cls : '');
      el.appendChild(document.createTextNode(label));
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'sq-chip-x';
      x.setAttribute('aria-label', 'Remove ' + label);
      x.textContent = '\u00d7';
      x.addEventListener('click', () => onRemove(start, end, also));
      el.appendChild(x);
      return el;
    };
    const lead = (text, cls) => {
      const el = document.createElement('span');
      el.className = 'sq-lead' + (cls ? ' ' + cls : '');
      el.textContent = text;
      box.appendChild(el);
    };
    lead('Searching for:');
    parsed.criteria.filter(c => !c.hidden).forEach(c => box.appendChild(chip(c.label, c.start, c.end, '', c.also)));
    parsed.models.forEach(m => box.appendChild(chip(m.label, m.start, m.end)));
    if (parsed.ignored.length) {
      lead('Not used:', 'sq-lead-ignored');
      parsed.ignored.forEach(w => box.appendChild(chip(w.text, w.start, w.end, 'sq-chip-ignored')));
    }
  }

  return { SEARCH_CORE_VERSION, reEsc, NUM_BEFORE, NUM_AFTER, numOp, numOk, opWords, normModel, modelHas, family, parseQuery, modelMatcher, removeSpan, renderSearchChips };
})();

if (typeof window !== 'undefined') window.SearchCore = SearchCore;
if (typeof module === 'object' && module && module.exports) module.exports = SearchCore;

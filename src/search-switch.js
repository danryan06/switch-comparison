/* Plain-language search: switch rules.

   Which phrases mean what on switchcomparison.com, and how a switch is tested against them.
   The parsing, chips and model matching come from src/search-core.js, shared with the AP and
   antenna sites. Both files are inlined into the page as classic scripts, so the core's
   functions are page globals; tests pass the imported core module in as `core` instead.

   People write the same thing many ways, so each rule takes every spelling we could think of,
   case-insensitively: "48-port", "48 ports", "48p"; "UPoE+", "PoE++", "802.3bt Type 4",
   "Class 8", "90W per port"; "RPS", "dual PSU", "redundant power supplies"; "4x 10G SFP+
   uplinks", "uplinks: 25G". Order matters: each match is blanked out before the next rule runs,
   so specific rules (UPoE+) run before general ones (PoE), and uplink phrases run before bare
   speeds so "10G uplinks" isn't also read as 10G access ports. */

const SW_VENDOR_ALIASES = {
  'cisco': ['Cisco', 'Cisco Meraki'],
  'meraki': ['Cisco Meraki'],
  'cisco meraki': ['Cisco Meraki'],
  'hpe aruba networking': ['HPE Aruba'],
  'hpe aruba': ['HPE Aruba'],
  'aruba': ['HPE Aruba'],
  'hpe': ['HPE Aruba'],
  'juniper': ['Juniper'],
  'juniper mist': ['Juniper'],
  'mist': ['Juniper'],
  'extreme networks': ['Extreme Networks'],
  'extreme': ['Extreme Networks'],
  'ruckus': ['RUCKUS'],
  'commscope': ['RUCKUS'],
  'ubiquiti': ['Ubiquiti'],
  'unifi': ['Ubiquiti'],
  'ubnt': ['Ubiquiti'],
  'fortinet': ['Fortinet'],
  'fortiswitch': ['Fortinet'],
  'arista': ['Arista'],
  'meter': ['Meter']
};

/* Product-line names that pick out families rather than whole vendors. */
const SW_FAMILY_ALIASES = [
  ['catalyst', /^Catalyst/i, 'Catalyst'],
  ['nexus', /^Nexus/i, 'Nexus'],
  ['icx', /^ICX/i, 'RUCKUS ICX'],
  ['aruba cx', /^CX/i, 'Aruba CX'],
  ['cx', /^CX/i, 'Aruba CX'],
  ['meraki ms', /^MS/i, 'Meraki MS'],
  ['ms', /^MS/i, 'Meraki MS'],
  ['ex', /^EX/i, 'Juniper EX'],
  ['pro max', /^Pro Max/i, 'UniFi Pro Max'],
  ['enterprise campus', /^Enterprise Campus/i, 'UniFi Enterprise Campus']
];

const SW_STOPWORDS = new Set((
  'a an the and or with without for of in on to at by from that which has have having need needs ' +
  'want looking look show me find give list i we our my any some all best good new newer latest ' +
  'switch switches switching model models unit units device devices port ports uplink uplinks ' +
  'up-link up-links plus more least minimum min maximum capable compatible support supports ' +
  'supporting supported option options type rated ready grade enterprise class only just also ' +
  'both either use using under over than like is are be can will should would must please it its ' +
  'one something power powered supply supplies psu psus poe budget total watt watts w managed ' +
  'network networking gigabit ethernet gig ge gbe speed speeds media module modules fixed ' +
  'built-in builtin layer per each closet idf mdf building floor office school campus'
).split(/\s+/));

/* "10G", "10 Gb", "10GbE", "10 Gbps", "10 gig", "2.5G", "100 gigabit". */
const SW_SPEED = '(\\d+(?:\\.\\d+)?)\\s?(?:g|gb|gbe|gbps|gig|gige|gigabit)(?![a-z0-9])';
/* Uplink and port types people name. */
const SW_PTYPE = '(qsfp[\\s-]?dd|qsfp28|qsfp\\s?\\+|qsfp|sfp56|sfp28|sfp\\s?\\+|sfp|rj[\\s-]?45|copper|m[\\s-]?gig|multi[\\s-]?gig|base[\\s-]?t)';
const SW_PTYPE_INFO = [
  [/^qsfp[\s-]?dd$/, 'QSFP-DD', /QSFP-?DD/i, 400],
  [/^qsfp28$/, 'QSFP28', /QSFP28/i, 100],
  [/^qsfp\s?\+$/, 'QSFP+', /QSFP\+/i, 40],
  [/^qsfp$/, 'QSFP', /QSFP/i, 40],
  [/^sfp56$/, 'SFP56', /(?<!Q)SFP56/i, 50],
  [/^sfp28$/, 'SFP28', /(?<!Q)SFP28/i, 25],
  [/^sfp\s?\+$/, 'SFP+', /(?<!Q)SFP\+/i, 10],
  [/^sfp$/, 'SFP', /(?<!Q)SFP/i, 1],
  [/^(rj[\s-]?45|copper|base[\s-]?t)$/, 'copper (RJ45)', /RJ45|copper|mGig|BASE-T/i, 1],
  [/^(m[\s-]?gig|multi[\s-]?gig)$/, 'mGig', /mGig|multigig|RJ45/i, 2.5]
];
const swPtypeOf = t => {
  const s = String(t || '').trim();
  const hit = SW_PTYPE_INFO.find(([re]) => re.test(s));
  return hit ? { name: hit[1], re: hit[2], speed: hit[3] } : null;
};

/* PoE per-port levels, in watts at the switch port. */
const SW_POE_LEVELS = [
  [90, 'UPoE+ / 802.3bt Type 4 (90W)'],
  [60, 'UPoE / 802.3bt Type 3 (60W)'],
  [30, 'PoE+ / 802.3at (30W)'],
  [15, 'PoE (802.3af or better)']
];
const swPoe = w => ({ kind: 'poe', value: w, label: SW_POE_LEVELS.find(l => l[0] === w)[1] });
const swClassWatts = c => c >= 7 ? 90 : c >= 5 ? 60 : c === 4 ? 30 : 15;

function swRules(vendors, famNames) {
  const N = '(\\d+(?:\\.\\d+)?)';
  const B = NUM_BEFORE_SW, A = NUM_AFTER_SW;
  const present = new Set(vendors);
  const vAliases = Object.entries(SW_VENDOR_ALIASES)
    .map(([a, v]) => [a, v.filter(x => present.has(x))]).filter(([, v]) => v.length);
  vendors.forEach(v => { const k = v.toLowerCase(); if (!vAliases.some(([a]) => a === k)) vAliases.push([k, [v]]); });
  vAliases.sort((x, y) => y[0].length - x[0].length);
  const vLookup = new Map(vAliases.map(([a, v]) => [a.replace(/[\s-]/g, ''), v]));
  const vendorRe = new RegExp('(?:\\b(not|no|non|except|excluding|exclude|without)[\\s-]+)?\\b(' +
    vAliases.map(([a]) => reEscSw(a).replace(/\\-|\s/g, '[\\s-]?')).join('|') + ')\\b', 'g');
  const fAliases = SW_FAMILY_ALIASES.filter(([, re]) => famNames.some(n => re.test(n)));
  const familyRe = new RegExp('(?:\\b(not|no|non|except|excluding)[\\s-]+)?\\b(' +
    fAliases.map(([a]) => reEscSw(a).replace(/\s/g, '[\\s-]?')).join('|') + ')\\b(?![\\s-]?\\d)', 'g');

  const speedNum = s => parseFloat(s);
  const uplink = (count, speed, type) => {
    const t = swPtypeOf(type);
    const sp = speed ? speedNum(speed) : (t ? t.speed : 0);
    if (!count && !sp && !t) return { kind: 'noop' };
    const n = count ? +count : 1;
    const parts = [];
    if (count) parts.push(`${n}x`);
    if (speed) parts.push(`${sp}G+`);
    if (t) parts.push(t.name);
    return { kind: 'uplink', value: { n, speed: sp, type: t }, label: 'Uplinks: ' + parts.join(' ') };
  };

  return [
    // Lifecycle.
    { re: /\bend[\s-]of[\s-](?:sale|life)\b|\beo[sl]\b|\bdiscontinued\b|\bretired\b/g, make: () => ({ kind: 'life', value: 'eos', label: 'End of sale' }) },
    { re: /\b(?:currently[\s-]sold|orderable|shipping|current[\s-](?:models?|products?|gen(?:eration)?))\b/g, make: () => ({ kind: 'life', value: 'current', label: 'Currently sold' }) },

    // Two-switch pairs before stacking ("StackWise Virtual" is MLAG, not a stack).
    { re: /\bm[\s-]?lag\b|\bmc[\s-]?lag\b|\bvpc\b|\bvsx\b|\bstackwise[\s-]?virtual\b|\bsvl\b|\bmulti[\s-]?chassis(?:[\s-](?:lag|link[\s-]aggregation|trunking))?\b|\bmct\b/g,
      make: () => ({ kind: 'mlag', label: 'MLAG / multichassis pair' }) },
    // Stacking with a member count: "stack of 8", "8-member stack", "stacks up to 10".
    { re: new RegExp('\\bstack(?:able|ing|ed|s)?\\s*(?:of|up\\s*to|to|with)?\\s*' + B + '(\\d{1,2})' + A + '(?:\\s*(?:members?|switch(?:es)?|units?|high|deep))?\\b', 'g'),
      make: m => { const op = numOpSw(m[1], m[3]) || 'ge'; return { kind: 'stackn', value: { op, n: +m[2] }, label: `Stacks ${opWordsSw(op, +m[2])} members` }; } },
    { re: /\b(\d{1,2})[\s-]*(?:members?|switch(?:es)?|units?|high)[\s-]+stack(?:s|ing|able)?\b/g,
      make: m => ({ kind: 'stackn', value: { op: 'ge', n: +m[1] }, label: `Stacks ${m[1]} or more members` }) },
    { re: /\b(?:non[\s-]?stack(?:able|ing)?|no[\s-]stack(?:ing)?|not[\s-]stack(?:able|ed)?|without[\s-]stack(?:ing)?|stand[\s-]?alone)\b/g,
      make: () => ({ kind: 'stack', value: false, label: 'Not stackable' }) },
    { re: /\b(?:stack(?:able|ing|ed|s)?|stackwise(?:[\s-]?\d+)?|stackpower|virtual[\s-]chassis|vsf|vcs?|ipcl)\b/g,
      make: () => ({ kind: 'stack', value: true, label: 'Stackable' }) },

    // Power supplies and fans. Field-replaceable first, then redundancy (RPS).
    { re: /\b(?:hot[\s-]?swap(?:pable)?|field[\s-]?replaceable|fru|modular|removable)[\s-]+(?:psus?|power[\s-]?suppl(?:y|ies)|power|supplies)\b/g,
      make: () => ({ kind: 'psufru', label: 'Field-replaceable power supplies' }) },
    { re: /\b(?:hot[\s-]?swap(?:pable)?|field[\s-]?replaceable|fru|replaceable|removable|modular)[\s-]+fans?(?:[\s-](?:trays?|modules?))?\b/g,
      make: () => ({ kind: 'fanfru', label: 'Field-replaceable fans' }) },
    { re: /\b(?:rps|xps|redundant[\s-]+(?:power(?:[\s-]+suppl(?:y|ies))?|psus?|supplies|ac|dc)|power[\s-]+redundancy|redundant(?![\s-]+(?:uplinks?|links?|paths?|ports?|fabric|sup))|dual[\s-]+(?:psus?|power(?:[\s-]+suppl(?:y|ies))?|supplies|power[\s-]+inputs?)|(?:2|two)[\s-]+(?:psus?|power[\s-]+suppl(?:y|ies))|n\s?\+\s?1|1\s?\+\s?1)/g,
      make: () => ({ kind: 'red', label: 'Redundant power (RPS)' }) },
    { re: /\b(?:fan[\s-]?less|silent|quiet|passive(?:ly)?[\s-]+cooled|no[\s-]+fans?|without[\s-]+fans?)\b/g,
      make: () => ({ kind: 'fanless', label: 'Fanless' }) },

    // Switches powered over PoE (pass-through), before the PoE rules read "PoE".
    { re: /\b(?:poe[\s-]+powered|powered[\s-]+(?:by|over|from)[\s-]+poe|poe[\s-]+pass[\s-]?through|pass[\s-]?through(?:[\s-]+poe)?|poe[\s-]+in(?:put)?|pd[\s-]+(?:port|mode|powered))\b/g,
      make: () => ({ kind: 'pd', label: 'Can run on PoE (pass-through)' }) },

    // PoE. Total budget first ("740W", "1440 watts of PoE", "PoE budget at least 1000W").
    { re: new RegExp('\\b(?:poe\\s+)?(?:budget|power\\s+budget)\\s*(?:of|:|=|is)?\\s*' + B + '(\\d{3,5})\\s*(?:w|watts?)?' + A + '(?![a-z0-9])', 'g'),
      make: m => { const op = numOpSw(m[1], m[3]) || 'ge'; return { kind: 'budget', value: { op, n: +m[2] }, label: `PoE budget ${opWordsSw(op, +m[2], 'W')}` }; } },
    { re: new RegExp(B + '\\b(\\d{3,5})\\s*-?\\s*(?:w|watts?)\\b' + A + '(?:\\s*(?:of\\s+)?(?:total\\s+)?(?:poe(?:\\s*\\+{1,2})?\\s*)?(?:budget|power|available|total)?\\b)?' + A, 'g'),
      make: m => { const op = numOpSw(m[1], m[3] || m[4]) || 'ge'; return { kind: 'budget', value: { op, n: +m[2] }, label: `PoE budget ${opWordsSw(op, +m[2], 'W')}` }; } },
    // No PoE.
    { re: /\b(?:non[\s-]?poe|no[\s-]+poe|without[\s-]+poe|data[\s-]+only|poe[\s-]?free)\b/g,
      make: () => ({ kind: 'nopoe', label: 'No PoE' }) },
    // Lists of classes: "Class 4, 5, 6", "class 4/5/6", "classes 5-8" -> the highest one.
    { re: /\b(?:poe\s+)?class(?:es)?\s*([0-8](?:\s*(?:,|\/|-|and|or|to|&)\s*[0-8])+)\b/g,
      make: m => swPoe(swClassWatts(Math.max(...m[1].match(/[0-8]/g).map(Number)))) },
    // 90W: UPoE+, 802.3bt Type 4, Class 7/8, PoE++ 90W.
    { re: /\bupoe\s?\+|\bupoe[\s-]?plus\b|\b(?:802\.3bt|bt|poe\s?\+\+|poe)?[\s-]*type[\s-]?4\b|\b(?:poe\s+)?class[\s-]?[78]\b|\bpoe\s?\+\+[\s-]*90\s*w?\b/g, make: () => swPoe(90) },
    // 60W: UPoE, PoE++, 802.3bt (Type 3), Class 5/6, 4PPoE.
    { re: /\bupoe\b|\bpoe\s?\+\+|\bpoe[\s-]?plus[\s-]?plus\b|\b802\.3\s?bt\b|\b(?:poe\s+)?type[\s-]?3\b|\b(?:poe\s+)?class[\s-]?[56]\b|\b4p[\s-]?poe\b|\bhi[\s-]?poe\b|\bhpoe\b/g, make: () => swPoe(60) },
    // 30W: PoE+, 802.3at, Class 4, Type 2.
    { re: /\bpoe\s?\+(?!\+)|\bpoe[\s-]?plus\b|\b802\.3\s?at\b|\b(?:poe\s+)?class[\s-]?4\b|\b(?:poe\s+)?type[\s-]?2\b|\bpoe[\s-]?at\b/g, make: () => swPoe(30) },
    // Any PoE: PoE, 802.3af, Class 0-3, Type 1.
    { re: /\b802\.3\s?af\b|\b(?:poe\s+)?class[\s-]?[0-3]\b|\b(?:poe\s+)?type[\s-]?1\b|\bpoe[\s-]?af\b|\bpoe\b/g, make: () => swPoe(15) },
    // Per-port watts: "30W per port", "60 W/port", "90 watt".
    { re: new RegExp(B + '\\b(\\d{1,2}(?:\\.\\d)?)\\s*-?\\s*(?:w|watts?)\\b(?:\\s*(?:per|\\/|a|each)\\s*port)?' + A, 'g'),
      make: m => { const op = numOpSw(m[1], m[3]) || 'ge'; const n = +m[2]; return { kind: 'ppw', value: { op, n }, label: `PoE ${opWordsSw(op, n, 'W')} per port` }; } },

    // Uplinks named after the word: "uplinks: 25G", "uplinks of 2x 100G QSFP28". Needs a speed or
    // type, so "10G uplinks and 24 ports" is left for the next rule.
    { re: new RegExp('\\b(?:uplinks?|up[\\s-]links?)\\s*(?:of|with|:|=|at|are|is)?\\s*(?:(\\d{1,2})\\s*x\\s*)?(?:' + SW_SPEED + '(?:\\s*' + SW_PTYPE + ')?|' + SW_PTYPE + ')', 'g'),
      make: m => uplink(m[1], m[2], m[3] || m[4]) },
    // Uplinks before the word: "4x 10G SFP+ uplinks", "2 x 25G uplinks", "10G uplinks", "SFP28 uplinks".
    { re: new RegExp('(?<![a-z0-9]-?)\\b(?:(\\d{1,2})(?:\\s*x\\s*|\\s+))?(?:' + SW_SPEED + '\\s*)?(?:' + SW_PTYPE + '\\s*)?(?:uplinks?|up[\\s-]links?|uplink\\s+ports?)\\b', 'g'),
      make: m => uplink(m[1], m[2], m[3]) },
    // "4x10G" without the word uplink: 8 or more is access ports, fewer is uplinks.
    { re: new RegExp('(?<![a-z0-9]-?)\\b(\\d{1,2})\\s*x\\s*' + SW_SPEED + '(?:\\s*' + SW_PTYPE + ')?', 'g'),
      make: m => +m[1] >= 8
        ? [{ kind: 'ports', value: { op: null, n: +m[1] }, label: `${m[1]} ports` }]
          .concat(m[3] && swPtypeOf(m[3]) && swPtypeOf(m[3]).name.startsWith('SFP') ? [{ kind: 'media', value: 'sfp', label: 'Fiber (SFP) access ports' }] : [])
          .concat([{ kind: 'aspeed', value: speedNum(m[2]), label: `Access ports ${speedNum(m[2])}G or faster` }])
        : uplink(m[1], m[2], m[3]) },

    // Port types on their own (no "uplink"): uplink or access ports of that type.
    { re: /\b(?:qsfp[\s-]?dd|qsfp28|qsfp\s?\+|qsfp|sfp56|sfp28|sfp\s?\+)(?![a-z0-9])/g,
      make: m => { const t = swPtypeOf(m[0]); return { kind: 'ptype', value: t, label: `${t.name} ports` }; } },

    // Access port speed. mGig and BASE-T mean copper.
    { re: /\b(?:m[\s-]?gig|multi[\s-]?gig(?:abit)?|mgbase[\s-]?t|nbase[\s-]?t|smart[\s-]?rate)\b/g,
      make: () => [{ kind: 'aspeed', value: 2.5, label: 'mGig (2.5G or faster) access ports' }, { kind: 'media', value: 'rj45', label: 'Copper access ports', hidden: true }] },
    { re: /\b(\d+(?:\.\d+)?)\s?g(?:b)?[\s-]?base[\s-]?t\b/g,
      make: m => [{ kind: 'aspeed', value: speedNum(m[1]), label: `${speedNum(m[1])}GBASE-T copper ports` }, { kind: 'media', value: 'rj45', label: 'Copper access ports', hidden: true }] },
    { re: new RegExp(B + '(?<![a-z0-9]-?)\\b' + SW_SPEED + A + '(?:\\s*(copper|rj[\\s-]?45|fiber|fibre|sfp|optical))?(?:\\s*(?:access|downlink|edge|user|client))?', 'g'),
      make: m => {
        const sp = speedNum(m[2]);
        // Access ports top out at 25G; 40G and up are uplink or fabric ports.
        if (sp > 25) return { kind: 'hispeed', value: sp, label: `${sp}G or faster ports (uplink or fabric)` };
        const out = [{ kind: 'aspeed', value: sp, label: `Access ports ${sp}G or faster` }];
        if (m[4]) out.push(/copper|rj/.test(m[4]) ? { kind: 'media', value: 'rj45', label: 'Copper access ports' } : { kind: 'media', value: 'sfp', label: 'Fiber (SFP) access ports' });
        return out;
      } },
    // Access media.
    { re: /\b(?:fiber|fibre|optical|sfp)(?:[\s-]+(?:access|downlink|edge))?\b/g, make: () => ({ kind: 'media', value: 'sfp', label: 'Fiber (SFP) access ports' }) },
    { re: /\b(?:copper|rj[\s-]?45|base[\s-]?t|utp)\b/g, make: () => ({ kind: 'media', value: 'rj45', label: 'Copper access ports' }) },

    // Port counts. "24 or 48 ports", "24/48-port".
    { re: /(?<![a-z0-9]-?)\b(\d{1,3})\s*(?:\/|or|,)\s*(\d{1,3})\s*-?\s*(?:ports?|pts?|p)\b/g,
      make: m => [+m[1], +m[2]].map(n => ({ kind: 'ports', value: { op: null, n }, label: `${n} ports` })) },
    // "48-port", "48 ports", "48port", "48p", "48pt", "at least 24 ports", "24+ ports".
    { re: new RegExp(B + '(?<![a-z0-9]-?)\\b(\\d{1,3})' + A + '\\s*-?\\s*(?:ports?|pts?|p|port\\s+count)\\b' + A, 'g'),
      make: m => { const op = numOpSw(m[1], m[3] || m[4]); const n = +m[2]; return { kind: 'ports', value: { op, n }, label: op ? `${opWordsSw(op, n)} ports` : `${n} ports` }; } },
    // "48 copper ports", "24 PoE+ ports" (the words between are read by their own rules).
    { re: /(?<![a-z0-9]-?)\b(\d{1,3})(?=\s+(?:[a-z0-9+.\-\/]+\s+){1,3}ports?\b)/g,
      make: m => ({ kind: 'ports', value: { op: null, n: +m[1] }, label: `${m[1]} ports` }) },
    // "port count 48", "ports: 24".
    { re: /\bports?\s*(?:count)?\s*(?::|=|of)?\s*(\d{1,3})\b/g,
      make: m => ({ kind: 'ports', value: { op: null, n: +m[1] }, label: `${m[1]} ports` }) },
    // A bare common size: "48 PoE switch".
    { re: new RegExp('(?<![\\w.\\-\\/])(8|12|16|24|48|96)' + A + '(?![\\w.\\-\\/])', 'g'),
      make: m => { const op = numOpSw(null, m[2]); return { kind: 'ports', value: { op, n: +m[1] }, label: op ? `${opWordsSw(op, +m[1])} ports` : `${m[1]} ports` }; } },

    // Routing.
    { re: /\b(?:bgp|evpn|vxlan|mp[\s-]?bgp)\b/g, make: () => ({ kind: 'bgp', label: 'BGP / EVPN' }) },
    { re: /\bospf\b|\bdynamic[\s-]+routing\b/g, make: () => ({ kind: 'ospf', label: 'OSPF (routed access)' }) },
    { re: /\b(?:layer[\s-]?2|l2)[\s-]+only\b|\bl2[\s-]+switch(?:es)?\b|\bswitching[\s-]+only\b/g, make: () => ({ kind: 'l2only', label: 'Layer 2 only' }) },
    { re: /\b(?:layer[\s-]?3|l3)(?:[\s-]+(?:lite|switch(?:es|ing)?|capable|routing))?\b|\brout(?:ed|ing|er)\b|\bstatic[\s-]+rout(?:es|ing)\b|\bip[\s-]+routing\b/g,
      make: () => ({ kind: 'l3', label: 'Layer 3 (routing)' }) },
    { re: /\b(?:layer[\s-]?2|l2)\b/g, make: () => ({ kind: 'noop' }) },
    { re: /\bmacsec(?:[\s-]?(256|128))?\b/g, make: m => ({ kind: 'macsec', value: m[1] || '', label: m[1] ? `MACsec ${m[1]}-bit` : 'MACsec' }) },

    // Size, mounting and environment.
    { re: /\b(?:compact|small|mini|tiny|half[\s-]width|short[\s-]depth)\b/g, make: () => ({ kind: 'ff', value: ['Compact', 'Desktop'], label: 'Compact or desktop' }) },
    { re: /\bdesk[\s-]?top\b/g, make: () => ({ kind: 'ff', value: ['Desktop'], mount: 'desktop', label: 'Desktop' }) },
    { re: /\b(?:1|one)[\s-]?(?:ru|u)\b|\b1[\s-]?rack[\s-]?units?\b/g, make: () => ({ kind: 'ff', value: ['1RU'], label: '1RU' }) },
    { re: /\b(?:2|two)[\s-]?(?:ru|u)\b/g, make: () => ({ kind: 'ff', value: ['2RU'], label: '2RU' }) },
    { re: /\brack[\s-]?mount(?:able|ed)?\b|\brack\b/g, make: () => ({ kind: 'ff', value: ['1RU', '1.2RU', '2RU'], mount: 'rack', label: 'Rack mount' }) },
    { re: /\bdin(?:[\s-]?rail)?(?:[\s-]?mount(?:ed|able)?)?\b/g, make: () => ({ kind: 'mount', value: 'din', label: 'DIN rail mount' }) },
    { re: /\bwall[\s-]?mount(?:ed|able)?\b|\bwall\b/g, make: () => ({ kind: 'mount', value: 'wall', label: 'Wall mount' }) },
    { re: /\b(?:rugged(?:ized)?|industrial|hardened|harsh|extended[\s-]+temp(?:erature)?s?|outdoor)\b/g, make: () => ({ kind: 'rug', label: 'Rugged / industrial' }) },

    // Campus role. Aggregation covers distribution and core lines.
    { re: /\b(?:aggregation|agg|distribution|dist|collapsed[\s-]+core|core|spine|backbone)\b/g, make: () => ({ kind: 'role', value: 'aggregation', label: 'Aggregation / core' }) },
    { re: /\b(?:access(?:[\s-]+(?:layer|switch(?:es)?))?|edge)\b(?![\s-]+points?)/g, make: () => ({ kind: 'role', value: 'access', label: 'Access' }) },

    // Product lines, then vendors (with "not").
    ...(fAliases.length ? [{ re: familyRe, make: m => {
      const f = fAliases.find(([a]) => a.replace(/\s/g, '') === m[2].replace(/[\s-]/g, ''));
      return f ? { kind: m[1] ? 'nofamily' : 'family', value: f[1], label: (m[1] ? 'Not ' : '') + f[2] } : null;
    } }] : []),
    { re: vendorRe, make: m => {
      const names = vLookup.get(m[2].replace(/[\s-]/g, '')) || [];
      return m[1] ? { kind: 'novendor', value: names, label: 'Not ' + names.join(' / ') }
        : { kind: 'vendor', value: names, label: names.join(' / ') };
    } }
  ];
}

/* The core is a page global in the browser; tests pass it in. */
let NUM_BEFORE_SW, NUM_AFTER_SW, numOpSw, opWordsSw, reEscSw;
function swUseCore(core) {
  NUM_BEFORE_SW = core.NUM_BEFORE; NUM_AFTER_SW = core.NUM_AFTER;
  numOpSw = core.numOp; opWordsSw = core.opWords; reEscSw = core.reEsc;
}

/* Names a leftover word can narrow to: the SKU, its display form and the family name. */
export const switchNames = (s, FAM) => [s.sku, s.sku.replace(/^CCS-/, ''), FAM[s.fam].name, FAM[s.fam].v + ' ' + FAM[s.fam].name];

export function parseSwitchQuery(text, model, core = globalThis) {
  swUseCore(core);
  const { FAM, SKUS } = model;
  const vendors = [...new Set(Object.values(FAM).map(f => f.v))];
  const famNames = [...new Set(Object.values(FAM).map(f => f.name))];
  const modelNames = [...new Set(SKUS.flatMap(s => switchNames(s, FAM)))];
  const skuNames = [...new Set(SKUS.flatMap(s => [s.sku, s.sku.replace(/^CCS-/, '')]))];
  const parsed = core.parseQuery(text, { rules: swRules(vendors, famNames), stopwords: SW_STOPWORDS, modelNames, skuNames });
  // Drop chips another chip already covers: "Copper" added by mGig when copper is also named,
  // and plain "PoE" when a higher PoE level is named ("Class 8 PoE").
  const topPoe = Math.max(0, ...parsed.criteria.filter(c => c.kind === 'poe').map(c => c.value));
  parsed.criteria = parsed.criteria.filter(c =>
    !(c.hidden && parsed.criteria.some(o => o !== c && o.kind === c.kind && !o.hidden)) &&
    !(c.kind === 'poe' && c.value < topPoe));
  return parsed;
}

const swPorts = s => s.ports.reduce((a, p) => a + p[0], 0);
const swMaxPortW = s => s.ports.length ? Math.max(...s.ports.map(p => p[2])) : 0;
const swMaxAccessSpd = s => s.ports.length ? Math.max(...s.ports.map(p => p[1])) : 0;
const swMaxBudget = s => s.psu.length ? Math.max(...s.psu.map(b => b[1])) : 0;
const swFabLabel = p => p[2] === 'qsfp-dd' ? 'QSFP-DD' : p[2] === 'qsfp' ? (p[1] >= 100 ? 'QSFP28' : 'QSFP+') : (p[1] >= 50 ? 'SFP56' : 'SFP');
const swAccLabel = p => p[3] === 'sfp' ? (p[1] >= 25 ? 'SFP28' : p[1] >= 10 ? 'SFP+' : 'SFP') : 'RJ45';

/* Every way a switch can offer uplinks: each uplink option (built-in or module), plus fabric
   ports on aggregation models. Each is [{count, speed}] with the option's label text. */
function swUplinkChoices(s, U) {
  const out = (s.up && U[s.up] ? U[s.up] : []).map(o => ({ label: o.n, ports: o.p.map(([count, speed]) => ({ count, speed })) }));
  if (s.fabric.length) out.push({ label: s.fabric.map(p => `${p[0]}x ${p[1]}G ${swFabLabel(p)}`).join(' + '), ports: s.fabric.map(p => ({ count: p[0], speed: p[1] })) });
  return out;
}

/* Same kind is OR (Cisco or Aruba; 24 or 48 ports); different kinds are AND. For PoE and
   speeds the highest requirement wins. A product line narrows its own vendor: "Cisco
   Catalyst" is Catalyst only, while "Aruba or Catalyst" is both. */
export function buildSwitchMatcher(parsed, model, core = globalThis) {
  const { FAM, U } = model;
  const by = k => parsed.criteria.filter(c => c.kind === k);
  // A vendor named together with one of its product lines ("Cisco Catalyst") is narrowed to that
  // line, so it adds nothing on its own; other vendors stay alternatives ("Aruba or Catalyst").
  const famsInRe = by('family').map(c => c.value);
  const narrowed = c => famsInRe.some(re => Object.values(FAM).some(x => c.value.includes(x.v) && re.test(x.name)));
  const vendorsIn = new Set(by('vendor').filter(c => !narrowed(c)).flatMap(c => c.value));
  const vendorsOut = new Set(by('novendor').flatMap(c => c.value));
  const famsIn = by('family').map(c => c.value);
  const famsOut = by('nofamily').map(c => c.value);
  const ports = by('ports').map(c => c.value);
  const portsEq = ports.filter(p => !p.op).map(p => p.n);
  const portsRange = ports.filter(p => p.op);
  const poe = by('poe').length ? Math.max(...by('poe').map(c => c.value)) : 0;
  const nopoe = by('nopoe').length > 0;
  const ppw = by('ppw').map(c => c.value);
  const budget = by('budget').map(c => c.value);
  const hispeed = by('hispeed').map(c => c.value);
  const aspeed = by('aspeed').length ? Math.max(...by('aspeed').map(c => c.value)) : 0;
  const media = new Set(by('media').map(c => c.value));
  const uplinks = by('uplink').map(c => c.value);
  const ptypes = by('ptype').map(c => c.value);
  const stackN = by('stackn').map(c => c.value);
  const stack = by('stack').map(c => c.value);
  const ffs = by('ff');
  const mounts = by('mount').map(c => c.value);
  const roles = new Set(by('role').map(c => c.value));
  const life = new Set(by('life').map(c => c.value));
  const macsec = by('macsec');
  const has = k => by(k).length > 0;
  const models = core.modelMatcher(parsed.models);

  return s => {
    const f = FAM[s.fam];
    // Brand: vendors and product lines.
    if (vendorsIn.size || famsIn.length) {
      if (!vendorsIn.has(f.v) && !famsIn.some(re => re.test(f.name))) return false;
    }
    if (vendorsOut.has(f.v) || famsOut.some(re => re.test(f.name))) return false;
    if (parsed.models.length && !models(switchNames(s, FAM))) return false;

    if (portsEq.length && !portsEq.includes(swPorts(s))) return false;
    if (portsRange.some(p => !core.numOk(swPorts(s), p.op, p.n))) return false;
    if (nopoe && swMaxPortW(s) > 0) return false;
    if (poe && swMaxPortW(s) < (poe === 15 ? 1 : poe)) return false;
    if (ppw.some(p => (p.op === 'le' ? swMaxPortW(s) === 0 || swMaxPortW(s) > p.n : swMaxPortW(s) < p.n))) return false;
    if (budget.some(b => !swMaxBudget(s) || !(b.op === 'le' ? swMaxBudget(s) <= b.n : swMaxBudget(s) >= b.n))) return false;
    // Speed and media together mean the same ports: "mGig" is copper ports at 2.5G or more.
    if ((aspeed || media.size) && !s.ports.some(p => p[1] >= aspeed && (!media.size || media.has(p[3])))) return false;

    if (uplinks.length || ptypes.length || hispeed.length) {
      const choices = swUplinkChoices(s, U);
      for (const u of uplinks) {
        const ok = choices.some(o => (!u.type || u.type.re.test(o.label)) &&
          o.ports.filter(p => p.speed >= (u.speed || 0)).reduce((a, p) => a + p.count, 0) >= u.n);
        if (!ok) return false;
      }
      for (const sp of hispeed) {
        if (!choices.some(o => o.ports.some(p => p.speed >= sp))) return false;
      }
      for (const t of ptypes) {
        const inUplinks = choices.some(o => t.re.test(o.label));
        const inAccess = s.ports.some(p => t.re.test(swAccLabel(p)));
        if (!inUplinks && !inAccess) return false;
      }
    }

    const smax = typeof s.smax === 'number' ? s.smax : 1;
    if (stack.some(v => v !== (smax > 1))) return false;
    if (stackN.some(v => !(smax > 1 && core.numOk(smax, v.op, v.n)))) return false;
    if (has('mlag') && !f.mlag) return false;
    if (has('red') && s.red.supported !== true) return false;
    if (has('psufru') && f.psuFru !== true) return false;
    if (has('fanfru') && f.fanFru !== true) return false;
    if (has('fanless') && !s.fanless) return false;
    if (has('pd') && !s.pd) return false;

    if (has('bgp') && !f.bgp) return false;
    if (has('ospf') && f.l3 === 'l2') return false;
    if (has('l3') && f.l3 === 'l2') return false;
    if (has('l2only') && f.l3 !== 'l2') return false;
    if (macsec.length) {
      const m = String(f.macsec || '');
      if (!m || /^(none|not listed|no)\b/i.test(m)) return false;
      if (macsec.some(c => c.value && !m.includes(c.value))) return false;
    }

    for (const c of ffs) {
      const okFf = c.value.includes(s.ff) || (c.mount && s.mount.includes(c.mount));
      if (!okFf) return false;
    }
    if (mounts.some(m => !s.mount.includes(m))) return false;
    if (has('rug') && !s.rug) return false;
    if (roles.size && !roles.has(f.role)) return false;
    if (life.size) {
      const cur = s.lc.status === 'current';
      if (!((life.has('current') && cur) || (life.has('eos') && !cur))) return false;
    }
    return true;
  };
}

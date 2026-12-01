/* Closet sizer and data model, shared by the app and the tests.

   This file is an ES module so test/ can import it. scripts/build.mjs inlines it
   into dist/index.html as a classic script, stripping the `export` keywords, so
   everything declared at the top level here becomes a global in the page.
   Keep it free of DOM access and UI state: callers pass the model and request in. */

/* ---------- data model ---------- */

/* Turns the raw data/ files into the compact shapes the app works with.
   Ports are [count, speedGbps, poeWatts, media]; PoE budgets are [config, watts, verify]. */
export function buildModel(DATA) {
  const SRC = {};
  for (const [k, s] of Object.entries(DATA.sources)) SRC[k] = { t: s.title, u: s.url };
  const U = {}, upMod = {};
  for (const [k, o] of Object.entries(DATA.uplinks)) {
    /* base: the option needs no module (the switch's built-in uplinks on a modular model). */
    U[k] = o.options.map(x => ({ n: x.label, p: x.ports.map(p => [p.count, p.speedGbps]), base: !!x.base }));
    upMod[k] = !!o.modular;
  }
  const FAM = {}, SKUS = [];
  for (const f of DATA.families) {
    FAM[f.id] = {
      v: f.vendor, vendorSlug: f.vendorSlug || "", name: f.family, role: f.role || "access",
      stack: { t: f.stacking.tech, bw: f.stacking.bandwidthGbps, max: f.stacking.maxMembers, rp: f.stacking.reservedPorts || null, note: f.stacking.note },
      mlag: f.mlag || null, l3: f.routing.tier, l3t: f.routing.summary, bgp: f.routing.bgp, routes: f.routeScale, mac: f.macTable,
      macsec: f.macsec, buf: f.buffer, psuFru: f.power.psuFieldReplaceable, red: f.power.redundancy, fanFru: f.fansFieldReplaceable,
      power: f.power.summary, lic: f.licensing, src: f.source, xsrc: f.additionalSources || [], famVerify: f.verify || [],
      fnote: f.verifyNote || "", lim: !!f.modelingLimitation
    };
    for (const m of f.models) SKUS.push({
      fam: f.id, sku: m.sku,
      ports: (m.accessPorts || []).map(p => [p.count, p.speedGbps, p.poeWatts, p.media || "rj45"]),
      fabric: (m.fabricPorts || []).map(p => [p.count, p.speedGbps, p.media || "qsfp"]),
      up: m.uplinks || null,
      /* Uplink ports this model gives up to the stack: { count, speedGbps } per member, or null. */
      rp: m.stackReservedPorts !== undefined ? m.stackReservedPorts : f.stacking.reservedPorts || null,
      /* Stack member limit for this model: the family's maxMembers unless the model overrides it (1 = cannot stack). */
      smax: m.stackMaxMembers !== undefined ? m.stackMaxMembers : f.stacking.maxMembers,
      psu: (m.poeBudgets || []).map(b => [b.config, b.watts, b.verify ? 1 : 0]),
      sw: m.switchingGbps, fwd: m.forwardingMpps, name: m.description || "", note: m.note || "", ff: m.formFactor || "1RU",
      src: m.source || f.source, fanless: !!m.fanless, pd: m.poweredBy || "", routes: m.routeScale || "", mac: m.macTable || "",
      buf: m.buffer || "",
      verify: [...(m.modelingLimitation ? [] : m.verify || []), ...(f.modelingLimitation ? [] : f.verify || [])],
      own: m.verify || [], lim: !!m.modelingLimitation, red: m.redundancy || f.power.redundancy, vnote: m.verifyNote || "",
      lc: m.lifecycle || f.lifecycle || { status: "current" },
      rug: (m.ruggedized !== undefined ? m.ruggedized : f.ruggedized) || false,
      temp: m.operatingTempC || f.operatingTempC || null, ip: m.ipRating || f.ipRating || "", mount: m.mounting || f.mounting || []
    });
  }
  return { SRC, U, upMod, FAM, SKUS };
}

/* ---------- helpers used by the sizer ---------- */

export const spdLabel = g => g >= 1 ? g + "G" : g * 1000 + "M";
export const totalPorts = s => s.ports.reduce((a, p) => a + p[0], 0);
export const poeCap = s => s.ports.reduce((a, p) => a + p[0] * p[2], 0);
/* Vendors state what the supplies make available, which on some models exceeds what the ports can draw. Sizing uses the lower of the two. */
export const usableW = (s, b) => Math.min(b[1], poeCap(s));
export const isCur = s => s.lc.status === "current";
/* End of support implies end of sale, so the later milestone is the one worth showing. */
export const lcShort = s => s.lc.status === "endOfSupport" ? "End of support " + (s.lc.endOfSupportDate || s.lc.endOfSaleDate) : "End of sale " + s.lc.endOfSaleDate;

/* ---------- sizing ---------- */

/* Can u switches of model s serve every demand? Demands take the slowest, lowest-PoE port that
   satisfies them, fastest and most power-hungry demands first, so scarce ports are not wasted. */
export function portsFeasible(s, dem, u) {
  return fitsInventory(s.ports.map(p => ({ g: p[1], w: p[2], m: p[3], n: p[0] * u })), dem);
}

/* Port inventory check shared by portsFeasible() and placePoe(): inv is [{ g, w, m, n }] (speed, per-port PoE,
   media, free count) and is used up in place. */
function fitsInventory(inv, dem) {
  inv.sort((a, b) => a.g - b.g || a.w - b.w);
  const ds = [...dem].sort((a, b) => b.spd - a.spd || b.w - a.w);
  for (const d of ds) {
    let need = d.qty;
    for (const t of inv) {
      if (need <= 0) break;
      if (t.m === d.m && t.g >= d.spd && t.w >= d.w) { const k = Math.min(t.n, need); t.n -= k; need -= k; }
    }
    if (need > 0) return false;
  }
  return true;
}

/* Places every powered device on one of u switches of model s and returns the PoE load of each switch.
   Devices go heaviest first (then fastest) onto the least-loaded switch that still has a free copper port
   meeting the device's speed and wattage; on that switch the device takes the slowest, lowest-PoE port that
   fits, as portsFeasible() does. Afterwards the unpowered demand (data and fiber ports) must still fit in the
   ports left over across all switches. Returns null when this greedy placement cannot place everything, so the
   caller can fall back to the conservative per-group figure.
   Result: { loads: [W per switch], groups: [[{ name, n, w }] per switch], max, lb } where lb is the lower bound
   max(total W / u, heaviest device W). max === lb means the placement is optimal. */
export function placePoe(s, groups, u, rest = []) {
  const sw = Array.from({ length: u }, () => ({ load: 0, inv: s.ports.map(p => ({ g: p[1], w: p[2], m: p[3], n: p[0] })).sort((a, b) => a.g - b.g || a.w - b.w), got: new Map() }));
  const devs = groups.map((g, i) => ({ ...g, i })).filter(g => g.qty > 0).sort((a, b) => b.w - a.w || b.spd - a.spd);
  let total = 0, heaviest = 0;
  for (const g of devs) {
    total += g.qty * g.w; if (g.w > heaviest) heaviest = g.w;
    for (let k = 0; k < g.qty; k++) {
      let placed = false;
      for (const x of [...sw].sort((a, b) => a.load - b.load)) {
        const port = x.inv.find(t => t.m === "rj45" && t.n > 0 && t.g >= g.spd && t.w >= g.w);
        if (!port) continue;
        port.n--; x.load += g.w; x.got.set(g.i, (x.got.get(g.i) || 0) + 1); placed = true; break;
      }
      if (!placed) return null;
    }
  }
  /* Leftover ports are pooled: data and fiber ports draw no PoE, so which switch they land on does not matter. */
  const pool = [];
  for (const x of sw) for (const t of x.inv) if (t.n > 0) pool.push({ ...t });
  if (rest.length && !fitsInventory(pool, rest)) return null;
  const loads = sw.map(x => x.load);
  return {
    loads, max: Math.max(...loads), lb: Math.max(total / u, heaviest),
    groups: sw.map(x => [...x.got].sort((a, b) => a[0] - b[0]).map(([i, n]) => ({ name: groups[i].name || "devices", n, w: groups[i].w })))
  };
}

/* Uplink ports one member gives up to the stack, out of option o, counting only ports at or above
   the requested speed. rp.speedGbps null means the stack takes the uplinks themselves (Aruba VSF);
   a number means those ports are removed from the uplinks of that speed, and cost nothing when
   that speed is below the request (they were not counted anyway). */
export function stackReserved(rp, o, upS) {
  if (!rp) return 0;
  const counted = o.p.reduce((a, x) => a + (x[1] >= upS ? x[0] : 0), 0);
  if (rp.speedGbps === null || rp.speedGbps === undefined) return Math.min(rp.count, counted);
  if (rp.speedGbps < upS) return 0;
  return Math.min(rp.count, o.p.reduce((a, x) => a + (x[1] === rp.speedGbps ? x[0] : 0), 0));
}

/* Uplinks at or above the requested speed across u switches.
   When the switches are stacked, each member loses the ports its stack reserves (s.rp):
   for example 2 per member on Aruba VSF, 4x 25G on EX4100, 4x 10G on EX4100-F.
   The option used is the built-in one (base: no module to buy) when it already meets the requested
   uplink count, and otherwise the option with the most uplinks.
   per is the best single-switch count before any stacking reservation. */
export function uplinkAvail(model, s, req, u) {
  if (!s.up) return { n: 0, opt: null, stk: 0, stkSpeed: null, per: 0 };
  const stacked = !!(req.stack && u > 1 && s.rp);
  let per = 0, best = null;
  const cands = model.U[s.up].map(o => {
    const n = o.p.reduce((a, x) => a + (x[1] >= req.upS ? x[0] : 0), 0);
    const r = stacked ? stackReserved(s.rp, o, req.upS) : 0;
    per = Math.max(per, n);
    const c = { o, a: Math.max(0, n - r), r };
    if (!best || c.a > best.a) best = c;
    return c;
  });
  const base = req.upN > 0 && cands.find(c => c.o.base && c.a > 0 && c.a * u >= req.upN);
  const pick = base || best;
  return { n: pick.a * u, opt: per === 0 ? null : pick.o, stk: pick.r * u, stkSpeed: pick.r ? (s.rp.speedGbps ?? null) : null, per };
}

/* Splits u switches into stacks of at most max members, filling each stack before the next:
   9 switches with an 8-member limit is [8, 1]. */
export function stackSplit(u, max) {
  const out = [];
  for (let left = u; left > 0; left -= max) out.push(Math.min(max, left));
  return out;
}

/* Sizes one model against a request. Returns null when the model is out of scope,
   { rej: reason } when it cannot meet the request, or the fewest-switches plan:
   { s, u, cfg, W, perSw, up, notes, ports, tier, reason, stacks, place }.
   place is the device placement from placePoe() that perSw was sized on, or null when the conservative
   per-group bound was used (no PoE demand, or the greedy placement could not do better).
   tier is "fit" unless stacking was asked for and the plan cannot be one stack:
   "multi" when a stackable family needs more members than its limit (stacks holds the split),
   "separate" when the family cannot stack at all (maxMembers 1). reason says why, for the UI.
   req: { groups:[{qty,w,spd,name}], data, fibN, fibS, upN, upS, ff, env, l3, head, stack, eos, vendors:Set } */
export function sizeOne(model, s, req) {
  const f = model.FAM[s.fam];
  if (req.vendors && req.vendors.size && !req.vendors.has(f.v)) return null;
  /* Aggregation and core families are not wiring-closet candidates, even when they carry
     a handful of low-speed ports. Pure fabric models have no accessPorts at all. */
  if (f.role === "aggregation") return null;
  if (!s.ports.length) return null;
  if (req.ff === "1RU" && s.ff !== "1RU") return null;
  if (req.ff === "small" && s.ff !== "Compact" && s.ff !== "Desktop") return null;
  if (!req.eos && !isCur(s)) return { rej: "End of sale" };
  if (req.env === "rugged" && !s.rug) return { rej: "Not built for rugged environments" };
  if (req.l3 !== "l2" && f.l3 === "l2") return { rej: "Layer 2 only (routing stays on the firewall or core)" };
  if (req.l3 === "bgp" && !f.bgp) return { rej: "No BGP or EVPN support" };
  const dem = [...req.groups.map(g => ({ qty: g.qty, w: g.w, spd: g.spd, m: "rj45", name: g.name }))];
  if (req.data > 0) dem.push({ qty: req.data, w: 0, spd: 1, m: "rj45", name: "data ports" });
  if (req.fibN > 0) dem.push({ qty: req.fibN, w: 0, spd: req.fibS, m: "sfp", name: "fiber ports" });
  for (const d of dem) {
    if (!s.ports.some(p => p[3] === d.m && p[1] >= d.spd && p[2] >= d.w)) {
      if (d.m === "sfp") return { rej: s.ports.some(p => p[3] === "sfp") ? `No ${spdLabel(d.spd)} SFP access ports` : "No SFP access ports" };
      if (!s.ports.some(p => p[3] === "rj45")) return { rej: "No copper access ports" };
      return { rej: d.w > Math.max(...s.ports.filter(p => p[3] === "rj45").map(p => p[2])) ? `No ports deliver ${d.w}W` : `No ${spdLabel(d.spd)} copper ports` };
    }
  }
  const W = req.groups.reduce((a, g) => a + g.qty * g.w, 0) * (1 + req.head / 100);
  if (W > 0 && !s.psu.length) return { rej: "No PoE" };
  if (req.upN > 0 && uplinkAvail(model, s, req, 1).per === 0) return { rej: `No ${spdLabel(req.upS)} uplinks` };
  const cfgs = [...s.psu].sort((a, b) => usableW(s, a) - usableW(s, b));
  for (let u = 1; u <= 12; u++) {
    if (!portsFeasible(s, dem, u)) continue;
    const up = uplinkAvail(model, s, req, u); if (up.n < req.upN) continue;
    /* Devices are whole, so size the supply for the busiest switch, not an even split of the total watts.
       The conservative bound puts ceil(qty/u) of every group on one switch; placePoe() spreads the devices
       across the switches (respecting each switch's ports) and is used whenever it is lower. For a single
       group both give ceil(qty/u) x W. */
    const bound = req.groups.reduce((a, g) => a + Math.ceil(g.qty / u) * g.w, 0);
    /* dem lists the device groups first, then data and fiber ports. */
    const pl = W > 0 ? placePoe(s, req.groups, u, dem.slice(req.groups.length)) : null;
    const place = pl && pl.max <= bound ? pl : null;
    const perSw = (place ? place.max : bound) * (1 + req.head / 100);
    let cfg = null; if (W > 0) { cfg = cfgs.find(c => usableW(s, c) >= perSw); if (!cfg) continue; }
    const notes = [];
    if (!isCur(s)) notes.push({ w: 1, t: lcShort(s) });
    if (req.stack && u > 1 && s.smax === null) notes.push({ t: `No hardware stack: managed as one fabric via ${f.stack.t}` });
    if (req.l3 !== "l2" && f.v === "Fortinet") notes.push({ t: "Routing needs Advanced Features license" });
    if (s.ff !== "1RU") notes.push({ t: s.ff + (s.fanless ? ", fanless" : "") });
    if (s.pd) notes.push({ t: "Can be PoE powered" });
    if (up.stk) notes.push({ w: 1, t: `${/stack/i.test(f.stack.t) ? f.stack.t : f.stack.t + " stacking"} uses ${up.stk} uplink ports${up.stkSpeed ? ` (${spdLabel(up.stkSpeed)})` : ""}, leaving ${up.n}` });
    if (req.l3 === "bgp" && s.fam.startsWith("c") && s.fam !== "c9350") notes.push({ t: "BGP needs Network Advantage" });
    if (req.l3 === "ospf" && s.fam.startsWith("c9200")) notes.push({ t: "Full OSPF needs Network Advantage" });
    if (model.upMod[s.up] && req.upN > 0 && !up.opt.base) notes.push({ t: "Uplink module required: " + up.opt.n.split(":")[0] + " (sold separately)" });
    if (s.note) notes.push({ t: s.note });
    let tier = "fit", reason = "", stacks = null;
    if (req.stack && u > 1 && s.smax === 1) {
      tier = "separate"; reason = `Not stackable: ${u} separate switches`;
    } else if (req.stack && u > 1 && s.smax !== null && u > s.smax) {
      stacks = stackSplit(u, s.smax); tier = "multi";
      reason = `${stacks.length} stacks (${stacks.join(" + ")}): ${f.stack.t} allows ${s.smax} members`;
    }
    return { s, u, cfg, W, perSw, up, notes, ports: totalPorts(s) * u, tier, reason, stacks, place };
  }
  return { rej: "Needs more than 12 switches" };
}

/* Sizes every model and ranks the fits: fewest switches, then smallest usable supply, then fewest ports,
   then highest switching capacity. Returns { ok, multi, separate, rej } where rej maps a reason to the SKUs
   it ruled out. With stacking asked for, ok holds only plans that work as one stack within the family's
   member limit; plans needing several stacks go to multi and non-stackable families to separate, each
   ranked on its own and never alongside real fits. Without stacking every plan is in ok, as before. */
export function sizeAll(model, req) {
  const ok = [], multi = [], separate = [], rej = {};
  for (const s of model.SKUS) {
    const r = sizeOne(model, s, req);
    if (!r) continue;
    if (r.rej) (rej[r.rej] = rej[r.rej] || []).push(s.sku);
    else (r.tier === "multi" ? multi : r.tier === "separate" ? separate : ok).push(r);
  }
  const rank = (a, b) => a.u - b.u || (a.cfg && b.cfg ? usableW(a.s, a.cfg) - usableW(b.s, b.cfg) : 0) || a.ports - b.ports || b.s.sw - a.s.sw;
  ok.sort(rank); multi.sort(rank); separate.sort(rank);
  return { ok, multi, separate, rej };
}

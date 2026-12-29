"use strict";
// Rules for combining the copy on this device with the copy in Drive. No browser or Google code here.
// base is the plan both copies shared after the last successful sync (null if never synced).
(function (root) {
  const valid = s => !!s && Array.isArray(s.goals) && s.goals.every(g => g.id && g.start && g.end &&
    Array.isArray(g.milestones) && Array.isArray(g.log) &&
    (g.habits === undefined || (Array.isArray(g.habits) && g.habits.every(h => h.id && Array.isArray(h.days)))) &&
    g.milestones.every(m => m.id && m.date && Array.isArray(m.tasks)));

  function decide(local, remote, base) {
    const l = local?.updatedAt || 0, r = remote?.updatedAt || 0, b = base?.updatedAt || 0;
    if (!remote) return l ? "upload" : "none";
    if (l === r) return "none";
    if (!l || l === b) return "download";
    if (r === b) return "upload";
    return "merge"; // both changed since the last sync
  }

  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const isList = x => Array.isArray(x) && x.every(i => i && typeof i === "object" && i.id);

  // a wins where both sides changed the same single value
  function mergeValue(base, a, b) {
    if (same(a, b) || same(b, base)) return a;
    if (same(a, base)) return b;
    if (isList(a) && isList(b)) return mergeList(isList(base) ? base : [], a, b);
    if (Array.isArray(a) && Array.isArray(b)) { // habit days
      const was = new Set(base || []), inA = new Set(a), inB = new Set(b);
      return [...new Set([...a, ...b])].filter(d => was.has(d) ? inA.has(d) && inB.has(d) : true);
    }
    if (a && b && typeof a === "object" && typeof b === "object") return mergeObject(base || {}, a, b);
    return a;
  }
  function mergeObject(base, a, b) {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const v = mergeValue(base[k], a[k], b[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  function mergeList(base, a, b) {
    const by = list => new Map(list.map(x => [x.id, x])), was = by(base), inA = by(a), inB = by(b), out = [];
    for (const id of new Set([...a, ...b].map(x => x.id))) {
      const o = was.get(id), x = inA.get(id), y = inB.get(id);
      if (x && y) out.push(mergeObject(o || {}, x, y));
      else if (!o || !same(o, x || y)) out.push(x || y); // new, or edited by one side and deleted by the other
    }
    return out;
  }
  // Combines two edited copies item by item, so different people's changes are all kept.
  function merge(base, mine, theirs) {
    const [a, b] = theirs.updatedAt > mine.updatedAt ? [theirs, mine] : [mine, theirs];
    const out = mergeObject(base || {}, a, b);
    out.cur = mine.cur;
    out.updatedAt = Math.max(Date.now(), a.updatedAt + 1);
    return out;
  }

  // io: readLocal, writeLocal, readRemote, writeRemote, getBase, setBase
  async function syncOnce(io) {
    const remote = await io.readRemote();
    if (remote && !valid(remote)) throw new Error("The file in Drive isn't a readable plan.");
    const local = io.readLocal(), base = io.getBase(); // read after the download so edits made meanwhile count
    const action = decide(local, remote, base);
    if (action === "download") {
      // which goal is open is personal to each device
      const keep = remote.goals.some(g => g.id === local?.cur) ? local.cur : remote.cur;
      io.writeLocal({ ...remote, cur: keep });
      io.setBase(remote);
    } else if (action === "upload") {
      await io.writeRemote(local); io.setBase(local);
    } else if (action === "merge") {
      const both = merge(base, local, remote);
      io.writeLocal(both); io.setBase(remote); // if the upload fails, "both" is still pending
      await io.writeRemote(both); io.setBase(both);
    } else if (remote && local) io.setBase(remote);
    return action;
  }

  const api = { decide, merge, syncOnce, valid };
  if (typeof module !== "undefined") module.exports = api; else root.PlanSync = api;
})(typeof window === "undefined" ? globalThis : window);

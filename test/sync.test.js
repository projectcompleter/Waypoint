const test = require("node:test");
const assert = require("node:assert");
const { decide, syncOnce } = require("../sync");
const plan = updatedAt => ({ updatedAt, goals: [] });

test("decides which copy wins", () => {
  assert.equal(decide(null, null, 0), "none");
  assert.equal(decide(plan(5), null, 0), "upload");
  assert.equal(decide(null, plan(5), 0), "download");          // new Mac
  assert.equal(decide(plan(5), plan(5), 5), "none");
  assert.equal(decide(plan(5), plan(9), 5), "download");       // changed elsewhere
  assert.equal(decide(plan(9), plan(5), 5), "upload");         // changed here, maybe offline
  assert.equal(decide(plan(7), plan(9), 5), "conflict-download");
  assert.equal(decide(plan(9), plan(7), 5), "conflict-upload");
});

test("keeps a copy of the losing plan", async () => {
  let local = plan(7), remote = plan(9), kept, base = 5;
  await syncOnce({ readLocal: () => local, writeLocal: p => { local = p; }, readRemote: async () => remote,
    writeRemote: async p => { remote = p; }, keepCopy: p => { kept = p; }, getBase: () => base, setBase: b => { base = b; } });
  assert.deepEqual([local.updatedAt, kept.updatedAt, base], [9, 7, 9]);
});

test("a failed upload leaves the change pending", async () => {
  let base = 5;
  await assert.rejects(syncOnce({ readLocal: () => plan(9), readRemote: async () => plan(5),
    writeRemote: async () => { throw new Error("fetch failed"); }, getBase: () => base, setBase: b => { base = b; } }));
  assert.equal(base, 5);
});

const test = require("node:test");
const assert = require("node:assert");
const { decide, merge, syncOnce, valid } = require("../docs/sync");
const plan = (updatedAt, goals = []) => ({ updatedAt, cur: goals[0]?.id || null, goals });
const goal = (o = {}) => ({ id: "g", name: "SAT", start: "2027-01-01", end: "2027-03-06", log: [], habits: [{ id: "h", title: "Q", days: ["2027-01-01"] }],
  milestones: [{ id: "m", title: "Math", date: "2027-02-01", done: false, tasks: [{ id: "t1", title: "a", done: false }, { id: "t2", title: "b", done: false }] }], ...o });
const copy = x => JSON.parse(JSON.stringify(x));
function device(local, base, drive) {
  const d = { local, base };
  d.sync = () => syncOnce({ readLocal: () => d.local, writeLocal: p => { d.local = p; }, readRemote: async () => copy(drive.plan),
    writeRemote: async p => { if (drive.down) throw new TypeError("offline"); drive.plan = copy(p); }, getBase: () => d.base, setBase: b => { d.base = copy(b); } });
  return d;
}

test("decides what to do", () => {
  assert.equal(decide(null, null, null), "none");
  assert.equal(decide(plan(5), null, null), "upload");
  assert.equal(decide(null, plan(5), null), "download");
  assert.equal(decide(plan(5), plan(5), plan(5)), "none");
  assert.equal(decide(plan(5), plan(9), plan(5)), "download");
  assert.equal(decide(plan(9), plan(5), plan(5)), "upload");
  assert.equal(decide(plan(7), plan(9), plan(5)), "merge");
});

test("two people's changes are both kept, and both devices end up the same", async () => {
  const start = plan(5, [goal()]), drive = { plan: copy(start) };
  const tutor = device(copy(start), copy(start), drive), parent = device(copy(start), copy(start), drive);
  tutor.local.goals[0].log.push({ id: "s1", date: "2027-01-10", value: 1250 }); tutor.local.updatedAt = 7;
  tutor.local.goals[0].habits[0].days.push("2027-01-02");
  parent.local.goals[0].milestones[0].tasks[0].done = true; parent.local.updatedAt = 8;
  parent.local.goals[0].habits[0].days = ["2027-01-03"]; // unticked the 1st, ticked the 3rd
  assert.equal(await tutor.sync(), "upload");
  assert.equal(await parent.sync(), "merge");
  assert.equal(await tutor.sync(), "download");
  const g = tutor.local.goals[0];
  assert.equal(g.log[0].value, 1250);
  assert.equal(g.milestones[0].tasks[0].done, true);
  assert.deepEqual([...g.habits[0].days].sort(), ["2027-01-02", "2027-01-03"]);
  assert.deepEqual(tutor.local.goals, parent.local.goals);
  assert.equal(await parent.sync(), "none");
  assert.ok(valid(drive.plan));
});

test("deletions stick, but an edit beats a deletion", () => {
  const base = plan(5, [goal()]), a = copy(base), b = copy(base);
  a.updatedAt = 7; a.goals[0].milestones[0].tasks = []; // deletes both tasks
  b.updatedAt = 8; b.goals[0].milestones[0].tasks[1].title = "edited";
  assert.deepEqual(merge(base, a, b).goals[0].milestones[0].tasks.map(t => t.title), ["edited"]);
});

test("the newer value wins when both changed the same thing", () => {
  const base = plan(5, [goal()]), a = copy(base), b = copy(base);
  a.updatedAt = 7; a.goals[0].name = "old"; b.updatedAt = 8; b.goals[0].name = "new";
  assert.equal(merge(base, a, b).goals[0].name, "new");
  assert.equal(merge(base, b, a).goals[0].name, "new");
});

test("downloading keeps the goal this device has open", async () => {
  const two = [goal(), goal({ id: "g2" })], drive = { plan: plan(9, two) };
  const d = device({ ...plan(5, two), cur: "g2" }, plan(5, two), drive);
  await d.sync();
  assert.equal(d.local.cur, "g2");
});

test("a failed upload leaves the change pending", async () => {
  const start = plan(5, [goal()]), drive = { plan: plan(6, [goal({ name: "theirs" })]), down: true };
  const d = device(copy(start), copy(start), drive);
  d.local.updatedAt = 9; d.local.goals[0].color = "red";
  await assert.rejects(d.sync());
  drive.down = false;
  assert.equal(await d.sync(), "upload");
  assert.equal(drive.plan.goals[0].name, "theirs"); assert.equal(drive.plan.goals[0].color, "red");
});

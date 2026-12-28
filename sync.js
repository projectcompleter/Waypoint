// Decides what to do with the local and Drive copies of a plan.
// base is the updatedAt value both copies shared after the last successful sync.
function decide(local, remote, base) {
  const l = local ? local.updatedAt : 0, r = remote ? remote.updatedAt : 0;
  if (!remote) return l ? "upload" : "none";
  if (l === r) return "none";
  if (!l || l === base) return "download";
  if (r === base) return "upload";
  return r > l ? "conflict-download" : "conflict-upload"; // both changed since the last sync
}

const valid = s => !!s && Array.isArray(s.goals) && s.goals.every(g => g.id && g.start && g.end &&
  Array.isArray(g.milestones) && Array.isArray(g.log) &&
  (g.habits === undefined || (Array.isArray(g.habits) && g.habits.every(h => h.id && Array.isArray(h.days)))) &&
  g.milestones.every(m => m.id && m.date && Array.isArray(m.tasks)));

// io: readLocal, writeLocal, readRemote, writeRemote, keepCopy, getBase, setBase
async function syncOnce(io) {
  const remote = await io.readRemote();
  if (remote && !valid(remote)) throw new Error("The file in Drive isn't a readable plan.");
  const local = io.readLocal(); // read after the download so edits made meanwhile count
  const action = decide(local, remote, io.getBase());
  if (action.startsWith("conflict")) io.keepCopy(action === "conflict-download" ? local : remote);
  if (action.endsWith("download")) { io.writeLocal(remote); io.setBase(remote.updatedAt); }
  else if (action.endsWith("upload")) { await io.writeRemote(local); io.setBase(local.updatedAt); }
  else if (remote && local && remote.updatedAt === local.updatedAt) io.setBase(local.updatedAt);
  return action;
}
module.exports = { decide, syncOnce, valid };

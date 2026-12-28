// Which server a tunnel was made for, kept as a label on the tunnel's own
// terminal so that it outlives the app: "<pid>@<start>[,<pid>@<start>...]", every
// process that listened on the port then, the shared server first. The system
// gives a pid out again once its process has ended; with the time it started
// (see started() in scan.js) it names one process for good.
// No imports: the tests run this file in Node.

export const MARK = "servers.share";

// `starts` is a Map pid -> start time. Null when one of them isn't known.
export function mark(pid, owners, starts) {
  const all = [pid, ...owners.filter((p) => p !== pid)];
  return all.every((p) => starts.has(p)) ? all.map((p) => `${p}@${starts.get(p)}`).join(",") : null;
}

// Whether the processes now on the port (`owners`) are those of the mark: the
// shared one still there, and none that wasn't. By pid only without `starts`.
export function matches(text, owners, starts) {
  const made = new Map((text ?? "").split(",").map((x) => x.split("@")).filter((x) => x.length === 2).map(([p, start]) => [Number(p), start]));
  return made.size > 0 && owners.includes([...made.keys()][0]) && owners.every((p) => made.has(p) && (!starts || starts.get(p) === made.get(p)));
}

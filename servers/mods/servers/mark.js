// Which server a tunnel was made for, kept as a label on the tunnel's own
// terminal so that it outlives the app: "<pid>[,<pid>...]:<hash>". The pids are
// what listened on the port then, the shared server first; the hash is of that
// server's command line, against a pid the system has since given to another.
// No imports: the tests run this file in Node.

export const MARK = "servers.share";

const hash = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
};

export const mark = (pid, owners, cmd) => `${[pid, ...owners.filter((p) => p !== pid)].join(",")}:${hash(cmd ?? "")}`;

// Whether the processes now on the port (`owners`) are those of the mark: the
// shared one still there, and none that wasn't. `cmd` is that pid's command
// line; leave it out when it hasn't been read yet.
export function matches(text, owners, cmd) {
  const m = /^(\d+(?:,\d+)*):([0-9a-f]+)$/.exec(text ?? "");
  if (!m) return false;
  const pids = m[1].split(",").map(Number);
  return owners.includes(pids[0]) && owners.every((p) => pids.includes(p)) && (cmd === undefined || hash(cmd ?? "") === m[2]);
}

export const pidOf = (text) => Number(/^\d+/.exec(text ?? "")?.[0] ?? 0);

// node --test servers/tests/share.test.cjs
// A public link must only ever show the server it was made for. The mod runs over a
// stand-in computer: its processes, ports and herdr-core terminals are plain objects, so
// nothing is started, killed or shared. MOD=<folder> tests another copy of the mod.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const runtime = process.env.MOD ? path.resolve(process.env.MOD) : path.join(__dirname, "../mods/servers");
const plain = (x) => JSON.parse(JSON.stringify(x));

// Processes { pid: { ppid, name, cmd, ports } }, terminals { address: { ... } } and what
// mods share: all of it outlives a restart of Herdr.
function computer() {
  const pc = { procs: {}, terms: {}, shared: {}, toasts: [], last: 1000, clock: 0, tableFails: false, onRun: null };
  pc.start = (cmd, ports, more = {}) => { const pid = ++pc.last; pc.procs[pid] = { ppid: 1, born: ++pc.clock, name: "node.exe", cmd, ports, ...more }; return pid; };
  pc.end = (pid) => { delete pc.procs[pid]; for (const [a, t] of Object.entries(pc.terms)) if (t.pid === pid) delete pc.terms[a]; };
  pc.tunnel = (port) => Object.values(pc.terms).find((t) => t.name === `share-${port}`);
  const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" }), no = { code: 1, stdout: "", stderr: "no" };
  pc.exec = async (cmd, args) => {
    if (cmd === "netstat") return ok(Object.entries(pc.procs).flatMap(([pid, p]) => p.ports.map((n) => `  TCP    127.0.0.1:${n}    0.0.0.0:0    LISTENING    ${pid}`)).join("\n"));
    if (cmd === "powershell" && /StartTime/.test(args.at(-1))) return ok(args.at(-1).match(/in ([\d,]+)/)[1].split(",").filter((p) => pc.procs[p]).map((p) => `${p} ${pc.procs[p].born}`).join("\r\n"));
    if (cmd === "powershell") return pc.tableFails ? no : ok(JSON.stringify(Object.entries(pc.procs).map(([pid, p]) => ({ ProcessId: Number(pid), ParentProcessId: p.ppid, Name: p.name, CommandLine: p.cmd }))));
    if (cmd === "taskkill") { pc.end(Number(args[1])); return ok(); }
    return ok(); // cloudflared --version
  };
  pc.hc = async (args) => {
    const [verb, address] = args;
    if (verb === "run") {
      const at = args.indexOf("--"), opt = (k) => args.slice(0, at).flatMap((a, i) => (a === k ? [args[i + 1]] : []));
      const argv = args.slice(at + 1), name = opt("--name")[0] ?? null, id = `t${++pc.last}`;
      const again = name ? { ports: [] } : pc.onRun?.() ?? { ports: [] };
      const pid = pc.start(argv.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" "), again.ports, name ? { name: "cloudflared.exe" } : {});
      pc.terms[id] = { address: id, name, pid, argv, state: "live", labels: Object.fromEntries(opt("--label").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])) };
      return ok(JSON.stringify({ address: id, name, state: "live" }));
    }
    const t = pc.terms[address];
    if (!t) return no;
    if (verb === "get") return ok(JSON.stringify(t));
    if (verb === "read") return ok(`https://${t.name}-link.trycloudflare.com`);
    if (verb === "kill") { pc.end(t.pid); return ok(); }
    if (verb === "label") { const l = args[2]; t.labels[l.slice(0, l.indexOf("="))] = l.slice(l.indexOf("=") + 1); return ok(); }
    return no;
  };
  return pc;
}

// The mod started over that computer, as when Herdr opens. `hidden`: its block is off screen.
async function herdr(pc, { hidden = false } = {}) {
  const pending = [], timers = [];
  const cx = { notify() {}, write_to_clipboard() {}, timer: { every: (ms, fn) => timers.push({ ms, fn }), after() {} }, spawn: (fn) => pending.push(fn(cx)) };
  const context = {
    Date, JSON, Map, Set, Math, Object, Number, String, View: class {},
    SliderState: { new: () => ({ on() {} }) },
    spaces: () => [], panes: () => [], agents: () => [], terminals: () => Object.values(pc.terms).map(plain),
    exec: pc.exec, hc: pc.hc, props: () => null, home: () => "/home", window: () => ({ platform: "windows" }), checking: () => false,
    layout: () => ({ id: "root", type: "column", children: [{ id: "servers", type: "block", hidden, content: { mod: "servers" } }] }),
    run() {}, notify: (n) => pc.toasts.push(n), shared: (k) => pc.shared[k], setShared: (k, v) => { pc.shared[k] = plain(v); },
    localStorage: { getItem: () => null, setItem() {} },
  };
  vm.createContext(context);
  for (const file of ["scan.js", "mark.js", "main.js"]) {
    if (!fs.existsSync(path.join(runtime, file))) continue; // the mod before mark.js
    const source = fs.readFileSync(path.join(runtime, file), "utf8").replace(/\r\n/g, "\n").replace(/^import\s+[\s\S]*?;\n/gm, "");
    const names = [...source.matchAll(/^export (?:default )?(?:async )?(?:class|function|const) (\w+)/gm)].map((m) => m[1]);
    vm.runInContext(`Object.assign(globalThis, (() => { ${source.replace(/^export (default )?/gm, "")}\nreturn { ${names.join(", ")} }; })());`, context);
  }
  const mod = new context.Servers();
  const settle = async () => { while (pending.length) await Promise.all(pending.splice(0)); };
  mod.init({}, cx);
  await settle();
  const reload = async () => { timers.find((t) => t.ms === 5000).fn(cx); await settle(); };
  const on = (port) => mod.servers.find((s) => s.port === port);
  const share = async (port) => { mod.share(on(port), cx); await settle(); await reload(); };
  const tick = () => timers.find((t) => t.ms === 5000).fn(cx);
  return { mod, cx, settle, reload, tick, on, share };
}

const A = "node C:\\work\\a\\node_modules\\vite\\bin\\vite.js", B = "node C:\\work\\b\\node_modules\\vite\\bin\\vite.js";
async function shared(options) {
  const pc = computer(), pid = pc.start(A, [3000]), app = await herdr(pc, options);
  await app.share(3000);
  assert.ok(pc.tunnel(3000), "shared to begin with");
  return { pc, pid, app };
}

// Another server on the port: the link is ended by the first scan that sees it.
test("ended when another project takes the port", async () => {
  const { pc, pid, app } = await shared();
  pc.end(pid); pc.start(B, [3000]);
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
  assert.match(pc.toasts.at(-1).title, /Stopped sharing :3000/);
});
test("ended while the section is hidden and nothing listens to it", async () => {
  const { pc, pid, app } = await shared({ hidden: true });
  pc.end(pid); pc.start(B, [3000]);
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended on the first scan after Herdr restarts, when the port changed hands meanwhile", async () => {
  const { pc, pid } = await shared();
  pc.end(pid); pc.start(B, [3000]);
  await herdr(pc, { hidden: true });
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended when the newcomer has the same command line (a global `serve` in another folder)", async () => {
  const { pc, pid, app } = await shared();
  pc.end(pid); pc.start(A, [3000]);
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended when another process joins the shared one on the port (127.0.0.1 and ::1)", async () => {
  const { pc, app } = await shared();
  pc.start(B, [3000]);
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended when the newcomer is a program the section doesn't list", async () => {
  const { pc, pid, app } = await shared();
  pc.end(pid); pc.start("postgres.exe -D data", [3000], { name: "postgres.exe" });
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended even when the process table can't be read", async () => {
  const { pc, pid, app } = await shared();
  pc.end(pid); pc.start(B, [3000]); pc.tableFails = true;
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
for (const [what, cmd] of [["another", B], ["the same", A]]) {
  test(`ended when a newcomer with ${what} command line was given the shared server's pid between two scans`, async () => {
    const { pc, pid, app } = await shared({ hidden: true });
    pc.end(pid); pc.procs[pid] = { ppid: 1, born: ++pc.clock, name: "node.exe", cmd, ports: [3000] };
    await app.reload();
    assert.equal(pc.tunnel(3000), undefined);
  });
}
test("ended when a newcomer was given the pid of a worker that shared the port", async () => {
  const pc = computer(); pc.start(A, [3000]);
  const worker = pc.start(A, [3000]), app = await herdr(pc);
  await app.share(3000);
  pc.end(worker); pc.procs[worker] = { ppid: 1, born: ++pc.clock, name: "node.exe", cmd: B, ports: [3000] };
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended when the newcomer was given the shared server's pid while Herdr was closed", async () => {
  const { pc, pid } = await shared();
  pc.end(pid); pc.procs[pid] = { ppid: 1, born: ++pc.clock, name: "node.exe", cmd: B, ports: [3000] };
  await herdr(pc);
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended at once when the server is gone", async () => {
  const { pc, pid, app } = await shared();
  pc.end(pid);
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended when it doesn't say which server it was made for (an older version's)", async () => {
  const { pc } = await shared();
  pc.tunnel(3000).labels = {};
  await herdr(pc);
  assert.equal(pc.tunnel(3000), undefined);
});
test("not started when the server was replaced since the last scan", async () => {
  const pc = computer(), pid = pc.start(A, [3000]), app = await herdr(pc);
  const s = app.on(3000);
  pc.end(pid); pc.start(B, [3000]);
  app.mod.share(s, app.cx); await app.settle();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended when another process takes the port during a restart from the mod", async () => {
  const { pc, app } = await shared();
  pc.onRun = () => { pc.start(B, [3000]); return { ports: [] }; };
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});

test("ended when, after a restart, a stranger has the old server's pid and the new one has its parent's", async () => {
  const pc = computer(), parent = pc.start("node C:\\work\\a\\run.js", []), pid = pc.start(A, [3000], { ppid: parent });
  const app = await herdr(pc);
  await app.share(3000);
  pc.onRun = () => { // the pid lists of the last scan would make the stranger the new server's child
    pc.end(parent);
    pc.procs[pid] = { ppid: 1, born: ++pc.clock, name: "node.exe", cmd: B, ports: [3000] };
    const last = pc.last; pc.last = parent - 1; queueMicrotask(() => { pc.last = last; });
    return { ports: [] };
  };
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});
test("ended when a restarted server listens from a child process: in doubt, not shared", async () => {
  const { pc, app } = await shared();
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  pc.start(A, [3000], { ppid: Object.values(pc.terms).find((t) => !t.name).pid });
  await app.reload();
  assert.equal(pc.tunnel(3000), undefined);
});

// The link is kept for the same server. The first and last pass before the change too (positive controls).
test("kept while the same server runs, also after Herdr restarts", async () => {
  const { pc, app } = await shared();
  for (let i = 0; i < 5; i++) await app.reload();
  await (await herdr(pc)).reload();
  assert.ok(pc.tunnel(3000));
});
test("kept by Restart, on every port of that server; then tied to the new process", async () => {
  const pc = computer(); pc.start(A, [3000, 3001]);
  const app = await herdr(pc);
  await app.share(3000); await app.share(3001);
  pc.onRun = () => ({ ports: [3000, 3001] });
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  for (let i = 0; i < 4; i++) await app.reload();
  assert.ok(pc.tunnel(3000) && pc.tunnel(3001), "kept");
  pc.end(app.on(3000).pid); pc.start(B, [3000, 3001]);
  await app.reload();
  assert.deepEqual([pc.tunnel(3000), pc.tunnel(3001)], [undefined, undefined]);
});
test("kept by Restart when the new process is given the old one's pid", async () => {
  const { pc, pid, app } = await shared();
  pc.onRun = () => { pc.last = pid - 1; return { ports: [3000] }; };
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  assert.equal(app.on(3000).pid, pid);
  await app.reload(); await app.reload();
  assert.ok(pc.tunnel(3000));
});
test("kept by Restart when a reload falls between the new server's start and the mod knowing its pid", async () => {
  const { pc, app } = await shared();
  pc.onRun = () => { queueMicrotask(app.tick); return { ports: [3000] }; };
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  await app.reload();
  assert.ok(pc.tunnel(3000));
});
test("kept by Restart when another server is stopped meanwhile", async () => {
  const pc = computer(); pc.start(A, [3000]); pc.start(B, [4000]);
  const app = await herdr(pc);
  await app.share(3000);
  const other = app.on(4000);
  pc.onRun = () => { queueMicrotask(() => app.mod.stop(other, app.cx)); return { ports: [3000] }; };
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  await app.reload();
  assert.ok(pc.tunnel(3000));
  assert.deepEqual([app.on(4000), app.mod.stopping.size], [undefined, 0], "and the stopped one is off the list");
});
test("kept by Restart when the server is slow to listen", async () => {
  const { pc, app } = await shared();
  app.mod.restart(app.on(3000), app.cx); await app.settle();
  for (let i = 0; i < 4; i++) await app.reload(); // nothing listens yet
  assert.ok(pc.tunnel(3000), "waits for it");
  pc.procs[Object.values(pc.terms).find((t) => !t.name).pid].ports = [3000];
  await app.reload(); await app.reload();
  assert.ok(pc.tunnel(3000));
});
test("a terminal that only has the name, and one on another machine, are left alone", async () => {
  const pc = computer(); pc.start(B, [3000]);
  pc.terms.t1 = { address: "t1", name: "share-3000", pid: 1, argv: ["htop"], state: "live", labels: {} };
  pc.terms["mac/t2"] = { address: "mac/t2", name: "share-3000", pid: 2, argv: ["cloudflared"], state: "live", labels: {} };
  await (await herdr(pc)).reload();
  assert.deepEqual(Object.keys(pc.terms), ["t1", "mac/t2"]);
});

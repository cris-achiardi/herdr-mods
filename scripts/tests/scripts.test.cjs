// node --test scripts/tests/scripts.test.cjs
// What the Scripts mod types into a shell or copies, given odd script and folder names.
// `hc` and the clipboard are stand-ins; the folder tests run the typed text in real shells
// (each skipped where that shell isn't installed). MOD=<folder> tests another copy of the mod.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const runtime = process.env.MOD ? path.resolve(process.env.MOD) : path.join(__dirname, "../mods/scripts");

function element() {
  const node = { nodes: [], handlers: {} };
  const proxy = new Proxy(node, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "child") return (c) => (target.nodes.push(c), proxy);
      if (key === "children") return (c) => (target.nodes.push(...c), proxy);
      if (key === "when") return (c, build) => (c && build(proxy), proxy);
      return (...args) => {
        if (key === "id") target.id = args[0];
        if (key === "on_click") target.handlers.click = args[0];
        if (key === "on_mouse_down") target.handlers[args[0]] = args[1];
        return proxy;
      };
    },
  });
  return proxy;
}
const find = (node, id) => (node?.id === id ? node : node?.nodes?.map((n) => find(n, id)).find(Boolean));

// The panel over a project with these script names, in folder `dir`, with one idle
// shell (`program`) open elsewhere. `out` collects what is sent, copied and offered.
async function panel({ names = ["dev"], dir = "/repo", program = "bash" }) {
  const pending = [], out = { sent: [], copied: [], menus: [] };
  const cx = { notify() {}, stop_propagation() {}, write_to_clipboard: (s) => out.copied.push(s), timer: { every() {}, after() {} }, spawn: (fn) => pending.push(fn(cx)) };
  const data = { name: "repo", manager: "npm", here: "", packages: [{ dir, rel: "", name: "repo", scripts: names.map((name) => ({ name, cmd: "echo hi" })) }] };
  let asked = 0;
  const context = {
    Date, JSON, Map, Set, Math, View: class {},
    div: element, v_flex: element, h_flex: element, svg: (p) => element().child(p),
    Input: { new: element }, InputState: { new: () => ({ on() {}, set_value() {}, value: () => "" }) },
    spaces: () => [{ active: true, folder: dir, tabs: [{ id: "t", name: "1" }] }],
    panes: () => [{ pane: "p", tab: "t", terminal: "t9", cwd: "/elsewhere", status: null, program: { key: program === "cmd" ? "cmd" : "shell", name: program, shell: true } }],
    terminals: () => [{ address: "t9", foreground: { name: program } }],
    focused: () => null, theme: () => new Proxy({}, { get: (_t, k) => String(k) }), layout: () => null, settings: () => ({}), props: () => ({ cwd: dir }),
    appHome: () => "/app", run() {}, shared: () => null, setShared() {}, closeOverlay() {}, openOverlay: (o) => out.menus.push(o.props),
    localStorage: { getItem: () => null, setItem() {} },
    exec: async () => ({ code: 0, stdout: JSON.stringify(data) }),
    hc: async (args) => {
      if (args[0] === "send") out.sent.push(args[2]);
      return { code: 0, stdout: JSON.stringify({ terminals: args[0] === "ls" && asked++ ? [{ state: "live", address: "new" }] : [] }) };
    },
  };
  vm.createContext(context);
  for (const file of ["shell.js", "main.js"]) {
    if (!fs.existsSync(path.join(runtime, file))) continue; // the mod before shell.js
    const source = fs.readFileSync(path.join(runtime, file), "utf8").replace(/\r\n/g, "\n").replace(/^import\s+[\s\S]*?;\n/gm, "");
    const found = [...source.matchAll(/^export (?:default )?(?:async )?(?:class|function|const) (\w+)/gm)].map((m) => m[1]);
    vm.runInContext(`Object.assign(globalThis, (() => { ${source.replace(/^export (default )?/gm, "")}\nreturn { ${found.join(", ")} }; })());`, context);
  }
  const mod = new context.Scripts();
  mod.init({}, cx);
  const settle = async () => { while (pending.length) await Promise.all(pending.splice(0)); };
  await settle();
  // Presses everything a person can on a script's row: the row, Copy, and each shell in its menu.
  const press = async (name) => {
    const row = find(mod.render(cx), `sc-:${name}`);
    assert.ok(row, `${name} is listed`);
    row.handlers.click?.({}, cx); await settle();
    find(row, `cp-:${name}`)?.handlers.click({}, cx);
    row.handlers.right?.({}, cx);
    for (const menu of out.menus) for (const into of menu.targets) { mod.start(menu.script, cx, into); await settle(); }
  };
  return { press, out };
}

for (const name of ["test; echo INJECTED", "a & calc", "a | b", "a$(id)", "a`id`", 'a"b', "a'b", "a\nb", "a\rb", "%PATH%", "a > f", "two words", "--help", "$HOME", ""]) {
  test(`never typed or copied: ${JSON.stringify(name)}`, async () => {
    const { press, out } = await panel({ names: [name] });
    await press(name);
    assert.deepEqual([out.sent, out.copied], [[], []]);
  });
}

// Positive control: passes before the change too.
test("common names still run and copy", async () => {
  for (const name of ["dev", "build:css", "test.unit", "lint-fix", "db/seed", "_private", "e2e_ci"]) {
    const { press, out } = await panel({ names: [name] });
    await press(name);
    assert.equal(out.sent[0], `npm run ${name}`);
    assert.deepEqual(out.copied, [`npm run ${name}`]);
    assert.ok(out.sent[1].endsWith(`npm run ${name}`), "from the menu too");
  }
});

// Folders whose names shells act on, made for real. The typed text runs in the real shell,
// with `npm run dev` swapped for a command that prints where it landed.
const FOLDERS = ["$(echo INJECTED)", "`echo INJECTED`", "it's", "a & echo INJECTED", "two words", "[x]", "a’; echo INJECTED; ‘b"];
const SHELLS = [
  { program: "bash", where: "pwd", args: (line) => ["-c", line] },
  { program: "zsh", where: "pwd", args: (line) => ["-c", line] },
  { program: "dash", where: "pwd", args: (line) => ["-c", line] },
  { program: "powershell", where: "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Location).Path", args: (line) => ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(line, "utf16le").toString("base64")] },
  { program: "pwsh", where: "(Get-Location).Path", args: (line) => ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(line, "utf16le").toString("base64")] },
  { program: "cmd", where: "chcp 65001 >nul & cd", args: (line) => ["/d", "/s", "/c", `"${line}"`], raw: true },
];
for (const { program, where, args, raw } of SHELLS) {
  const there = spawnSync(program, args(program === "cmd" ? "ver" : "exit 0"), { windowsVerbatimArguments: raw }).status === 0;
  test(`${program}: a folder's name is not expanded by the cd`, { skip: !there && "not installed" }, async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-scripts-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    for (const folder of FOLDERS) {
      const dir = path.join(root, folder);
      fs.mkdirSync(dir);
      const { press, out } = await panel({ dir, program });
      await press("dev");
      const line = out.sent[1]; // [0] is the new terminal's, which needs no cd
      assert.ok(line, `${folder}: offered`);
      const r = spawnSync(program, args(line.replace("npm run dev", where)), { encoding: "utf8", windowsVerbatimArguments: raw });
      assert.deepEqual(r.stdout.trim().split(/\r?\n/).map((l) => path.basename(l)), [folder], `${folder}: ${line} ${r.stderr}`);
    }
  });
}

test("a folder that can't be written for the shell is not offered there", async () => {
  for (const [program, dir] of [["cmd", "C:\\%PATH%"], ["cmd", "C:\\a!b!"], ["bash", "/a\nb"], ["powershell", "C:\\a\rb"], ["fish", "/$(id)"], ["nu", "/a;b"]]) {
    const { press, out } = await panel({ dir, program });
    await press("dev");
    assert.deepEqual(out.sent, ["npm run dev"], `${program} ${JSON.stringify(dir)}`); // the new terminal only
  }
});

test("a shell this mod doesn't know still gets an ordinary folder", async () => {
  const { press, out } = await panel({ dir: "/work/my repo", program: "fish" });
  await press("dev");
  assert.equal(out.sent[1], 'cd "/work/my repo"; npm run dev');
});

// Modified from Herdr Desktop's shipped `tabs` mod 0.1.15 (https://github.com/herdrdev/herdr-app,
// Apache-2.0) by cris-achiardi: panel buttons open their mod as a pane in the shown tab,
// GitHub/Skills/Scripts buttons, a right-click pane menu and a Workspace link. See ../../NOTICE.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, closeOverlay, props, focused, theme, window, shared, layout, layouts, settings } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Every panel button opens its mod as a pane in the shown tab, not in the side
// panel: a click opens one (or closes the one there, however it was opened).
// Button id -> mod. Files, Changes and Git are Herdr's own mods, used unchanged.
const MODS = { files: "files", changes: "changes", graph: "git-graph", github: "github", skills: "skills", scripts: "scripts" };
const PANES = Object.values(MODS);

// Where a click opens a panel: beside the focused terminal, or under another
// panel pane of the tab, so panels pile up in one column next to the terminals.
function openPane(id, tab, direction) {
  const mine = panes().filter(p => p.tab === tab);
  const panel = direction ? null : mine.find(p => PANES.includes(p.mod));
  const at = panel?.pane ?? focused()?.pane ?? mine.find(p => p.terminal)?.pane;
  run("pane.split", { direction: direction ?? (panel ? "down" : "right"), mod: id, ...(at ? { pane: at } : {}) });
}

export default class Tabs extends View {
  init(_props, cx) {
    // Role "panel-menu" (props { role: "panel-menu", panel }) is a panel button's
    // right-click menu, opened as a popup of this mod.
    if (props()?.role === "panel-menu") { this.menu = true; this.at = 0; this.handle = cx.focus_handle(); this.handle.focus(); return; }
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  // Opens the panel as a pane beside the focused one; the side panel lets go of it
  // if it was showing it, so it isn't on screen twice.
  menuView() {
    const t = theme(), { panel, overlay } = props();
    const items = [["Open as pane below", "down"], ["Open as pane to the right", "right"]];
    const choose = (i) => {
      const tab = spaces().find(p => p.active)?.tabs?.find(c => c.active)?.id;
      openPane(panel, tab, items[i][1]);
      closeOverlay(overlay);
    };
    return v_flex().id("panel-menu").track_focus(this.handle).w_full().p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down" || e.key === "up") this.at = (this.at + 1) % items.length;
        else if (e.key === "enter") choose(this.at);
        else if (e.key === "escape") closeOverlay(overlay);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(items.map(([label], i) => h_flex().id(`panel-menu-${i}`).h(31).px(8).items_center().rounded(7).cursor_pointer().text_color(t.foreground)
        .when(i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).on_click(() => choose(i)).child(label)));
  }

  render() {
    if (this.menu) return this.menuView();
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const item = (c, i) => {
      const program = panes().find(p => p.tab === c.id && p.program?.agent)?.program ?? panes().find(p => p.tab === c.id)?.program;
      const name = /^tb\d+$/.test(c.name) ? program?.name ?? "Terminal" : c.name;
      return h_flex().id(`tab-${c.id}`).h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .when(i <= active, el => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex(x => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    // A panel hidden with layout.hide (the mod-switches dialog) loses its button too.
    const shows = id => !find(root, id)?.hidden;
    // Panes are not side panels: a space that remembered one of them doesn't get it back there.
    // Which of Herdr's panels the welcome turned on (their buttons show only then).
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    // No side panel is remembered any more: a space that had one open gets it closed.
    this.syncPanel(space, panel, body, []);
    const tabId = shown[active]?.id;
    const panelButton = (id, label, icon, alert) => {
      const mod = MODS[id];
      const open = panes().find(p => p.tab === tabId && p.mod === mod);
      const on = Boolean(open);
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          openOverlay({ mod: "tabs-graph", kind: "popup", at: "pointer", width: 210, height: 72, props: { role: "panel-menu", panel: mod } });
        })
        .on_click(() => {
          if (open) run("pane.close", { pane: open.pane }); else if (tabId) openPane(mod, tabId);
        }).child(svg(icon).size(14)).child(label)
        .when(Boolean(alert), el => el.child(div().size(6).flex_none().rounded(3).bg(t.accent)));
    };
    return h_flex().size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => { if (Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? "tab.prev" : "tab.next"); })
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
        .children(shown.map(item)))
      // Workspace: the workspaces mod's layout picker, sized to its rows (31px each, 5px padding).
      .child(h_flex().id("workspace").h(26).px(8).flex_none().items_center().rounded(6).text_size(12).text_color(t.muted)
        .hover(s => s.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", stop)
        .on_click(() => openOverlay({ mod: "workspaces", kind: "popup", width: 220,
          height: 10 + 31 * Math.max(1, layouts().filter(n => !["main", "terminals", "win98"].includes(n)).length) }))
        .child("Workspace"))
      .child(button("tab-new", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .when(enabled.includes("files") && shows("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes") && shows("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .when(shows("graph"), el => el.child(panelButton("graph", "Git", "mods/git-graph/icons/graph.svg")))
      .when(shows("github"), el => el.child(panelButton("github", "GitHub", "mods/github/pr.svg", shared("github.attention") > 0)))
      .when(shows("skills"), el => el.child(panelButton("skills", "Skills", "mods/skills/skill.svg")))
      .when(shows("scripts"), el => el.child(panelButton("scripts", "Scripts", "mods/scripts/play.svg")))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/tabs-graph/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/tabs-graph/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/tabs-graph/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}

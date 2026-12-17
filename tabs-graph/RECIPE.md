# Tab Bar (tabs-graph)

> **Modified copy** of Herdr Desktop's shipped `tabs` mod 0.1.15 (Apache-2.0); see [NOTICE](NOTICE).

A tab bar mod for the `tabs` block of a layout. It is Herdr's `tabs` with panel buttons that open their mod as a pane in the shown tab instead of selecting a child of the side panel's `panel-body` stack.

## Install

1. Copy `mods/tabs-graph/` to `~/.config/herdr-app/mods/tabs-graph/`.
2. In the person's own layout (`layouts/<name>.json`, never a shipped one; `layout.clone` first if theirs is shipped), set the tab bar block's content to `{ "mod": "tabs-graph" }`. Keep its `window_drag: true` and 42px height.
3. Install the mods the buttons open, or tell the person which buttons will open an empty pane: `files`, `changes` (shipped), `git-graph` (not in this repository), `github`, `skills`, `scripts`, `workspaces` (this repository).
4. `herdr-app check tabs-graph`.

## How it behaves

- `MODS` maps button ids to mods: `files`, `changes`, `graph` → `git-graph`, `github`, `skills`, `scripts`. A button is lit while `panes()` has a row with `tab` the shown tab and `mod` its mod.
- Click: lit → `pane.close {pane}` on that row; else `openPane(mod, tab)`: `pane.split {direction: "down", pane: <a panel pane of the tab>}` if the tab already has one of `MODS`' panes, else `pane.split {direction: "right", pane: focused().pane ?? first terminal pane of the tab}`.
- Right-click: `openOverlay({ mod: "tabs-graph", kind: "popup", at: "pointer", width: 210, height: 72, props: { role: "panel-menu", panel: <mod> } })`. `init` sees `role === "panel-menu"`, focuses its own handle and renders two rows (↑/↓, Enter, Esc); a row runs `openPane` with `down` or `right`, then `closeOverlay(props().overlay)`.
- A button shows unless the layout has a block with its id that is `hidden` (the mod-switches dialog hides them that way). Files and Changes also need to be in `shared("workspace.panels")` (default `["files", "changes"]`).
- `syncPanel` runs with no enabled panels, so a space that had a remembered side panel gets `layout.hide {id: "panel"}`, and `localStorage.panels` records null for it.
- GitHub's button draws a 6px `accent` dot when `shared("github.attention") > 0`.
- Workspace: `openOverlay({ mod: "workspaces", kind: "popup", width: 220, height: 10 + 31 * <layouts minus main, terminals, win98> })`.

## Done when

- The tab bar shows Workspace, `+` and the six panel buttons.
- Clicking GitHub opens a GitHub pane right of the terminal and lights the button; clicking Skills puts a Skills pane under it; clicking GitHub again closes its pane.
- A pane opened from the command palette lights its button, and the button closes it.
- Right-clicking a button offers below / to the right.

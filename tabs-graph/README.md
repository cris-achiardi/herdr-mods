# Tab Bar for Herdr

A tab bar in which every panel button opens its panel as a **pane** beside your terminals instead of in the side panel. Click a button to open the pane in the tab you're looking at; click it again to close it, however it was opened. Panels pile up in one column next to the terminals, so you can have GitHub on top and Skills below.

![Tab Bar](preview.png)

> **Modified copy.** This is Herdr Desktop's shipped `tabs` mod (0.1.15, Apache-2.0) with changes; see [NOTICE](NOTICE). The mod is named `tabs-graph`, the name it has in the layout it was built for.

## What it adds

- **Panel buttons:** Files, Changes, Git, GitHub, Skills, Scripts. A click opens that mod as a pane in the shown tab: to the right of the focused pane, or under a panel pane already in the tab. A click closes it again. The button is lit while the pane is open.
- **Right-click** a panel button: "Open as pane below" or "Open as pane to the right".
- **Workspace** link: opens the [Workspaces](../workspaces/) menu of layouts.
- A dot on GitHub when something waits on you (the [GitHub](../github/) panel's attention count).
- The rest is Herdr's tab bar: tabs with agent status, drag to reorder, double-click to rename, right-click menu, `+` menu, window buttons.

## Requirements

The buttons open other mods. Those that aren't installed open an empty pane.

| Button | Needs |
|---|---|
| Files, Changes | Herdr (shipped) |
| Git | a `git-graph` mod (not part of this repository) |
| GitHub, Skills, Scripts | [GitHub](../github/), [Skills](../skills/), [Scripts](../scripts/) |
| Workspace | [Workspaces](../workspaces/) |

## Install

Ask your Herdr agent:

> Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/cris-achiardi/herdr-mods/tree/main/tabs-graph

It follows [RECIPE.md](RECIPE.md): copy `mods/tabs-graph/` into `~/.config/herdr-app/mods/`, then point your layout's tab bar block at `tabs-graph`.

## What it runs

App commands only: `pane.split`, `pane.close`, `layout.hide`, the tab commands, `window.*`. No programs, no network.

## Limits

- Panes belong to their tab: a panel opened in one tab isn't in the others.
- Herdr's Files, Changes and Git fall back to the space's folder when you click inside their own pane (see the root README, "Panels as panes").
- A pane's header shows the mod's name in lowercase (`files`, `git-graph`).
- The side panel is no longer used. A space that remembered an open side panel gets it closed.
- Every button shows even when its mod isn't installed (see Requirements).
- The Workspace menu's hidden layouts (`main`, `terminals`, `win98`) are fixed in `main.js`.
- Built and used on Windows with Herdr 0.1.15 to 0.1.21. Untested on macOS and Linux.

## License

Apache-2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE).

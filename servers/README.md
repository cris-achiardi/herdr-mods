# Servers for Herdr

A sidebar section for the [Herdr](https://herdr.dev) desktop app that lists the local servers running on your computer, under the space each belongs to, with buttons to restart each one, stop it, share it through a public link and open it in the browser.

![Servers](preview.png)

## What it adds

- **The running servers**: every process listening on a TCP port that was started from a Herdr terminal, or that is a dev runtime (node, bun, deno, python, ruby, php, java, dotnet and a few more). Each shows its project folder's name and its port. Agents are left out: an agent program such as Codex listens on a local port of its own, but it is an agent, not a server.
- **Grouped by space**: a server sits under the space whose terminal started it, or whose terminals are in its folder. The rest go under "Other". Click a space's row to fold its servers away.
- **Restart**: stops the server and runs its command again in its folder, for when hot reload gives up. The new one runs in the background as a herdr-core terminal without a pane (`hc ls` shows it).
- **Stop**: ends the server's process and the processes it started.
- **Share**: gives the server a temporary public address (`https://<random words>.trycloudflare.com`) through a Cloudflare quick tunnel and copies it. The address shows under the server; click it to copy it again, or its ✕ to stop sharing. **Anyone who has the link can see the server until you stop sharing**; there is no password. The link belongs to that one running server: when it ends, or another program takes its port, the link is ended too, and sharing again gives a new one. Restart from this list keeps it.
- **Open in browser**: opens `http://localhost:<port>`.
- **Shared with the sidebar**: each scan is also published so [Sidebar Plus](../sidebar-plus/) can list servers under their spaces, with the same buttons; it asks this mod to restart, stop or share. While Sidebar Plus listens the scans keep running even with this section hidden, so you can switch the section off (Ctrl+Shift+M with [Mod Switches](../mod-switches/)).
- Click a server to go to its space.
- **Its own height**: the section is as tall as its list. Drag its top edge (the pointer turns into a resize cursor there) and it keeps the height you gave it, also after a restart; double-click the edge or the "Servers" heading and it fits itself again.

## Requirements

- Windows: `netstat`, `taskkill` and Windows PowerShell, all part of the system.
- macOS and Linux: `lsof` (or `ss` on Linux), `ps` and `kill`.

Nothing to install for the list; it does not need Node.js.

Share needs [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) (`winget install Cloudflare.cloudflared`, `brew install cloudflared`). No Cloudflare account is needed.

## Install

Ask your Herdr agent:

> Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/cris-achiardi/herdr-mods/tree/main/servers

It follows [RECIPE.md](RECIPE.md). Installation has two parts:

1. Copy `mods/servers/` into `~/.config/herdr-app/mods/`.
2. **Give it a place.** `mod.json` uses `"place": "none"`. Add a `servers` block to your layout's sidebar, under the agents list. RECIPE.md has the edit.

Herdr's shipped layouts are read-only and restored on every start, so on a stock setup step 2 means cloning the `main` layout and editing the clone.

## What it runs

Every 5 seconds while the section is on screen, or while anything is shared:

- `netstat -ano` on Windows, `lsof -nP -iTCP -sTCP:LISTEN -Fpn` elsewhere (`ss -ltnpH` without `lsof`), to list the listening ports;
- only when a process it hasn't seen starts listening, the process list: `Get-CimInstance Win32_Process` through PowerShell on Windows, `ps -A -o pid=,ppid=,args=` elsewhere; and on macOS and Linux the new process's working folder (`lsof -a -d cwd -p <pid>`, `readlink /proc/<pid>/cwd`).

When you click Stop: `taskkill /PID <pid> /T /F` on Windows, `kill <pid>` elsewhere. When you click Restart: the same, then `hc run --bg --rm --no-parent --cwd <folder> -- <the server's command>`. When you click Open, the system browser.

When you click Share: `cloudflared --version` to find the program, then `hc run --bg --rm --no-parent --name share-<port> --label servers.share=<pid>@<start time> -- cloudflared tunnel --url http://localhost:<port> --http-host-header localhost`, and `hc read` on that terminal to get its address. On every reload `hc get` reads that label and the system is asked when that process started (`Get-Process` through PowerShell on Windows, about a quarter of a second; `/proc/<pid>/stat` on Linux; `ps` on macOS); stopping the share, or anything but the shared server being on the port, runs `hc kill` on the tunnel. After a Restart, `hc label` ties it to the new process. **While a server is shared, cloudflared keeps a connection to Cloudflare and the server is reachable from the internet.**

The mod itself makes no network requests and writes no files.

## Limits

- **Stop is immediate and forced on Windows.** There is no confirmation, and the server gets no chance to clean up.
- **Restart runs the server's own command, not the script that launched it.** `npm run dev` comes back as `node …/astro.js dev`: same arguments and folder, but environment variables set by the launching script or typed before the command (`PORT=4400 pnpm dev`) are lost, and a server that was running in a terminal comes back in the background, not in that terminal.
- Restart is offered only when the server's folder is known. On macOS and Linux arguments containing spaces are not rebuilt correctly.
- A shared address is new every time, and stays up after Herdr closes: the tunnel runs in herdr-core. It ends when you stop sharing, stop the server from this list, or on the first reload after the server went away or its port changed hands.
- **When a link can still show another server.** A tunnel leads to a port, and the check runs every 5 seconds. If the shared server ends and another program takes its port, the old link shows that program:
  - with Herdr open: until the next reload, about 5 seconds, a few more if the computer is busy;
  - **with Herdr closed, or a layout without this mod: for as long as that lasts.** Nothing checks then. The first reload after Herdr opens ends the link. Stop sharing before you close Herdr;
  - while the listening ports, or a process's start time, can't be read (the section shows "Couldn't list the servers"): until they can.
- A tool that replaces the server's process when files change (nodemon, `node --watch`) ends the link at the first change. Hot reload inside one process (Vite, Astro) doesn't. After Restart, a server that takes over a minute to listen loses its link, and so does one that listens from a child process (a cluster, or Python from a virtual environment on Windows): only the process Restart started is accepted.
- A link made by an earlier version of this mod doesn't say which server it was for, and is ended on the first reload after updating.
- Quick tunnels are Cloudflare's testing service: no uptime promise, a cap on simultaneous requests, and no Server-Sent Events. The visitor's hot reload through the link is untested.
- The tunnel tells the server the request is for `localhost`, so servers that refuse unknown hosts (Vite, Astro) answer. A server that builds absolute links from the host name will hand visitors `localhost` links.
- A server restarted by a watcher or a process manager (nodemon, pm2, a Windows service) comes back after Stop.
- Processes whose command line contains `mcp` are left out: agents' MCP servers listen on ports too. A project of yours with `mcp` in its path is hidden with them.
- Databases and other services not started from a Herdr terminal (PostgreSQL as a service, Docker's proxy) are not listed.
- On Windows a server's folder is read off its command line (the project around `node_modules`, else the script's folder), so a server started without a path in its command (`python -m http.server`) is named after its program and lands under "Other" unless a Herdr terminal started it.
- Open always uses `http://localhost`; an HTTPS-only server needs the address fixed by hand.
- Spaces on other machines are not covered.
- Built and used on Windows with Herdr 0.1.15. macOS and Linux are untested.

## License

MIT, see [LICENSE](../LICENSE). Icons are drawn after [Lucide](https://lucide.dev) (ISC, see `mods/servers/LICENSE-lucide.txt`).

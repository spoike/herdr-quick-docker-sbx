# Docker Sandboxes Switcher

A dialog that shows the Docker Sandboxes (`sbx`) over the current Herdr space's workspace, so several projects under one parent folder (for example `~/Projects/acme/{web,api,…}`) can share them. Press `cmd-shift-s`, pick a sandbox with up/down, then what to run in it: the agent opens in a new tab, a split or the current terminal, working in the space's own project folder, inside that sandbox.

![Docker Sandboxes Switcher](preview.png)

## What you see

A dialog, 780 × 580 px, `popover` background, 18 px padding, 10 px gap, text 13 px. Paths are shown with the home folder as `~`. Top to bottom:

1. **Title row:** "Sandboxes · <space name>" (15 px, semibold) and "Esc" at the right (11 px, `dim`).
2. **Workspace line:** "Workspace", the workspace's folder name (semibold), its full path and "agents start in <project>" (11 px, `dim`, truncated), an **Auto** button (only after a manual choice) and **Change…**. Folder pills (one per folder from the project up to, not including, home, plus workspaces existing sandboxes use, plus **Choose…** for the system folder picker) show only after **Change…**, or once the list has loaded and no workspace covers the project (then the line says to click the folder and create a sandbox).
3. **Error line** (only on failure): `raised` background, `blocked` text; with an **sbx login** button when sbx isn't signed in.
4. **Two columns** (the selected command row shows its **Tab / Here / Split →** buttons):
   - **Left, 210 px:** one 40 px row per sandbox over the workspace (running ones first): status dot (`working` when running, else `dim`), name, status. Then one "+ new <agent> sandbox" row (`accent`) for each installed agent with no sandbox here. The selected row has a `selected` background.
   - **Right, a bordered panel:** for a sandbox: name (17 px), status dot and status, then Agent, Mounts and Starts in. Under "Run in this sandbox" the command rows: the sandbox's own agent (`claude`) and `bash` (a shell-type sandbox shows only `bash`). A sandbox ships only its own agent, so another agent means another sandbox. The selected command row shows **Tab**, **Here** and **Split →** buttons, the remembered mode filled. At the bottom: Running/Stopped, **Stop** (when running) and **Delete** (asks "Really delete?"). For a "+ new" row: the `sbx create <agent> <workspace>` line and a **Create** button.
5. **Footer:** the checkbox "Skip permission prompts" (off) and, at the right, the key hint.

## How it behaves

- **Open and close:** `cmd-shift-s` opens it (also in the command palette as "Docker Sandboxes Switcher"); Esc closes it. The dialog takes the keyboard on open.
- **Keyboard (a virtual focus ring: the dialog keeps the real focus and draws the focused stop with an `accent` border):** Tab / Shift+Tab walk the stops in this order, wrapping: Auto, Change… (and the folder pills + Choose… while open) → sandbox list → command list → the selected command's **Tab / Here / Split →** buttons → Stop → Delete → "Skip permission prompts". On open the sandbox list has focus.
  - **In a list:** up/down move the highlight (the detail follows); ←/→ jump between the sandbox list and the command list; **Enter** runs the highlighted command with the **remembered mode** (from the sandbox list: the sandbox's own agent, or `bash` for a shell sandbox; on a "+ new" row: creates it).
  - **On a button or the checkbox:** **Enter** or **Space** presses it. Arrow keys do nothing there.
  - **Esc:** on a button, returns to the list you were in; on a list, closes the dialog.
- **Remembered mode:** `shared("herdr-quick-docker-sbx.mode")`, `"tab"` (default), `"here"` or `"split"`, kept across restarts. Pressing a mode button launches the selected command that way and, if the launch went ahead, remembers it; the remembered mode's button is drawn primary (`solid`). A refused launch (no focused terminal, or an agent) does not change it. There are no modifier shortcuts (Shift+Enter, Ctrl+Shift+Enter were removed).
- **Modes:** *tab* opens a new tab named `<Agent> (sbx)` in the space (its terminal starts in the project folder); *here* types the same line into the focused terminal with `hc send`, which also presses Enter (refused with an error if no terminal is focused or the focused terminal is an agent); *split* splits the focused pane to the right (`pane.split right`).
- **Mouse:** clicking a sandbox or a command row only selects it, so a stray click launches nothing; only the mode buttons launch. Every button also moves the focus ring to itself.
- **Footer hint:** in a list `↑↓ choose · ←→ switch list · ⏎ run (<mode>) · Tab buttons · Esc close`; on a button `⏎ press · Tab next · Esc back`. `<mode>` is "new tab", "this terminal" or "split right".
- **The command run:** `sbx exec -it -w <project folder> <sandbox name> <command> [flags]`. Commands: `claude`, `opencode`, `codex`, `gemini`, `copilot`, `bash`. The line is shell-quoted when typed into a terminal (single quotes, doubled on Windows/PowerShell).
- **Flags:** with "Skip permission prompts" on, Claude gets `--dangerously-skip-permissions`, Codex `--dangerously-bypass-approvals-and-sandbox`, Gemini `--yolo`, Copilot `--yolo`; OpenCode and bash none.
- **bash is in every sandbox:** the `bash` command runs in the selected sandbox, so there is no "+ new shell sandbox" entry (an existing `shell-…` sandbox is still listed and runs `bash`). A "+ new" entry exists only for an agent with no sandbox over this workspace.
- **Which agents get a "+ new" entry:** those installed on this computer per `knownAgents()` (all, until it answers).
- **Project folder:** the focused terminal's folder if in the shown space, else the first terminal's folder there, else the space's folder.
- **Workspace:** the folder clicked for this space (remembered across restarts in `shared("herdr-quick-docker-sbx.map")`); otherwise the workspace of an existing sandbox that contains the project folder (longest match wins). A clicked folder is used only while it contains the project folder (outside it the automatic rule applies; the choice is kept). **Auto** forgets the choice. Pills are only offered for folders that contain the project folder.
- **Create** runs `sbx create --no-progress <agent> <workspace>` (up to 10 minutes), then refreshes; it does not start anything. **Stop** runs `sbx stop <name>`. **Delete** asks once, then `sbx rm --force <name>`.
- **Refresh:** `sbx ls --json` on open and every 5 seconds. Not signed in: "Not signed in to Docker." and an **sbx login** button (opens a tab running `sbx login`). `sbx` missing: an error telling the person to install Docker Sandboxes.
- **Remote spaces:** "This space is on another machine; sandboxes run locally." and nothing to start.

- **Selection** follows its entry, not its position: it stays on the same sandbox when the list re-sorts, and a created sandbox takes over from its "+ new" row.
- **Errors:** a failed create, stop, delete or launch stays on the error line until the next action; an `sbx ls` error clears when a refresh succeeds and shows first.

## Built from

- `mods/herdr-quick-docker-sbx/mod.json`: `{ "place": "none", "title": "Docker Sandboxes Switcher", "overlay": { "kind": "dialog", "width": 780, "height": 580 }, "palette": [{ "title": "Docker Sandboxes Switcher", "command": "mod.open", "args": { "name": "herdr-quick-docker-sbx" }, … }] }`.
- Key (merge into `keys.json` `global`; ask before replacing an existing `cmd-shift-s`): `"cmd-shift-s": "mod.open:herdr-quick-docker-sbx"`.
- `main.js`: one `View` holding the data and handlers (`refresh`, `project`, `workspace`, `candidates`, `own`, `box`, `launch(mode)`, `create`, `act`, `pick`, `choose`); `ui.js`: `renderDialog(view, cx)` draws everything and handles keys. Uses `gpui-kit` (`div`), `gpui-base` (`v_flex`, `h_flex`) and `herdr` (`exec`, `hc`, `agents`, `focused`, `knownAgents`, `spaces`, `panes`, `theme`, `run`, `props`, `closeOverlay`, `pickFolder`, `home`, `shared`, `setShared`, `window`).
- Commands run: `tab.new {name, space, folder, argv}`, `pane.split {direction: "right", argv}`. Programs: `hc send`, `sbx ls --json`, `sbx create`, `sbx stop`, `sbx rm`, `sbx login`, and `sbx exec`.
- `sbx ls --json` is read tolerantly (array, wrapper object or map by name; fields `name`, `status`/`state`, `agent`, `workspaces`).
- Colors from `theme()`: `popover`, `surface`, `foreground`, `muted`, `dim`, `accent`, `selected`, `raised`, `border`, `input`, `hover`, `solid`, `solid_foreground`, `working`, `blocked`.

## Watch out

- **`~` is for display only:** the commands run, and `sbx` receives, the full path (a quoted `~` would not expand).
- **Keep the two errors apart** (`listError` from the 5-second refresh, `error` from actions), or the refresh wipes action errors.
- **Tested on macOS only.** The shortcut in `keys.json` is `cmd-shift-s`.
- **A sandbox's workspace is fixed at creation** and mounted at the same absolute path inside. To share one between projects its workspace must be a parent of them all. Agents start in the project through `sbx exec -w`.
- **A sandbox is built for one agent** (`claude-acme`, `codex-acme`) and only has that agent's CLI plus `bash`. Running another agent in it fails ("not found"), so the dialog offers only those two; use a new sandbox for another agent. Installing an agent into a sandbox with npm works but was dropped to keep this simple (a localhost OAuth callback can't reach the sandbox either; sbx uses stored secrets).
- **Never reuse the `cx` from `render` inside a click handler;** every handler takes the `cx` it is given.
- **A row's container must stretch:** the two-column row needs `.items_stretch()` and `.h_full()` on its panels, or the right panel shrinks and the command list gets zero height.
- Arrow keys arrive as `left`/`right`/`up`/`down`; the dialog normalises an `arrow` prefix too.
- `pickFolder` takes no starting folder; that is why the ancestor pills exist.
- Workspaces equal to `/` or the home folder are never offered.
- **Claude Code's Remote Control (`/remote-control`) needs `sbx settings set claude.remoteControl true`**; without it the sbx credential proxy overwrites its tokens and the session dies with "Transport recovery exhausted (code 4094)". Seen on sbx v0.50.1.
- Cursor's agent is left out (its command name inside a sandbox wasn't verified). Windows paths are normalised but untested.
- **Here** types into whatever terminal is focused: use it at a shell prompt.
- Tab and Enter are handled by the dialog itself (virtual focus), not by Herdr's own focus system; the arrow keys, Tab and Space are intercepted before the dialog's buttons see them.
- `herdr-app check` runs `sbx ls` for real.

## Done when

- No path in the dialog shows the home folder's real name; the launched command still has the full path.
- A failed **Create** still shows its error after the next refresh.
- With the second sandbox selected, a change in which one is running keeps the selection on the same sandbox.
- A folder chosen for a space is ignored while the space is outside it, and used again once back.
- `herdr-app check mods/herdr-quick-docker-sbx` passes and `herdr-app status` shows no errors.
- `cmd-shift-s` opens the dialog; Esc closes it.
- In a space under a folder that existing sandboxes cover, those sandboxes are listed without a click, and no folder pills show.
- Up/down moves the sandbox selection and the detail follows; right shows a highlighted command; left goes back.
- Tab walks Auto/Change… → list → commands → Tab/Here/Split → → Stop → Delete → Skip prompts, with an `accent` border on the focused stop; Esc on a button returns to the list, Esc on a list closes.
- Plain Enter in a list runs the highlighted command in a new tab (the default mode), and `sbx ls` still lists one `claude-acme`. Tab-ing to **Split →** and pressing Enter opens it as a split; the next plain Enter splits too, also after restarting Herdr.
- Clicking a command row selects it and launches nothing.
- Enter on **Here** in a plain shell types the `sbx exec …` line into it; with an agent focused it shows the refusal and the remembered mode is unchanged.
- With no sandbox covering the project, the workspace line says so, folder pills appear, and creating from a "+ new" row runs `sbx create <agent> <folder>`.
- Delete asks "Really delete?" before removing; a shell command never deletes another agent's sandbox without that step.
- With `sbx` signed out: "Not signed in to Docker." and an **sbx login** button. A space on another machine shows the "another machine" message.

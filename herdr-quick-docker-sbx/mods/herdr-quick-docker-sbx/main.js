// Docker Sandboxes Switcher: pick one of the workspace's sandboxes, then what to run in it. A sandbox
// is shared by every project under its workspace folder (e.g. ~/Projects/acme, one sandbox per agent
// over it: claude-acme, codex-acme, ...); the agent starts in the project folder under that workspace
// with `sbx exec -w`. bash runs in whichever sandbox is selected.
// Open it with `mod.open:herdr-quick-docker-sbx`; ui.js draws the dialog and has the keyboard model.
// Local spaces only.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, hc, agents, focused, knownAgents, spaces, panes, theme, run, props, closeOverlay, pickFolder, home, shared, setShared, window } from "herdr";

// `cmd` is what runs inside the sandbox; `args` skip permission prompts, which
// is what the sandbox boundary is for (off unless toggled).
import { renderDialog } from "./ui.js";

const AGENTS = [
  { id: "claude", title: "Claude Code", cmd: "claude", args: ["--dangerously-skip-permissions"] },
  { id: "opencode", title: "OpenCode", cmd: "opencode", args: [] },
  { id: "codex", title: "Codex CLI", cmd: "codex", args: ["--dangerously-bypass-approvals-and-sandbox"] },
  { id: "gemini", title: "Gemini CLI", cmd: "gemini", args: ["--yolo"] },
  { id: "copilot", title: "Copilot CLI", cmd: "copilot", args: ["--yolo"] },
  { id: "shell", title: "Shell", cmd: "bash", args: [] },
];

const MAP = "herdr-quick-docker-sbx.map";
const MODE = "herdr-quick-docker-sbx.mode"; // how plain Enter launches: "tab" | "here" | "split" (the last mode button pressed)

// One shell word: bare when safe, else single-quoted (doubled quotes in PowerShell).
const quote = (a) => /^[\w@%+=:,./-]+$/.test(a) ? a
  : window()?.platform === "windows" ? `'${a.replace(/'/g, "''")}'` : `'${a.replace(/'/g, "'\\''")}'`;

// Paths compare with "/" separators, no trailing slash, and without case on Windows.
const norm = (p) => {
  const s = String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return window()?.platform === "windows" ? s.toLowerCase() : s;
};
const within = (dir, root) => {
  const d = norm(dir);
  const r = norm(root);
  return Boolean(r) && (d === r || d.startsWith(`${r}/`));
};
const parentOf = (p) => String(p).replace(/[\\/]+$/, "").replace(/[\\/][^\\/]*$/, "") || "/";
const baseOf = (p) => String(p).replace(/[\\/]+$/, "").split(/[\\/]/).pop() || String(p);
const usable = (p) => Boolean(p) && norm(p) !== "" && norm(p) !== norm(home());

// `sbx ls --json` has no documented shape: take a bare array, a wrapper object,
// or a map keyed by name, and read the fields under the names it might use.
function parseList(text) {
  const parsed = JSON.parse(text || "[]");
  let items = [];
  if (Array.isArray(parsed)) items = parsed;
  else if (parsed && typeof parsed === "object") {
    const key = ["sandboxes", "items", "Sandboxes"].find((k) => k in parsed);
    if (key) items = parsed[key] ?? [];
    else items = Object.entries(parsed).map(([name, v]) => ({ name, ...v }));
  }
  return items.map((i) => {
    const ws = i.workspaces ?? i.workspace ?? i.Workspaces ?? [];
    const list = (Array.isArray(ws) ? ws : String(ws).split(",")).map((w) =>
      String(typeof w === "string" ? w : w?.path ?? w?.Path ?? w?.host_path ?? "").trim().replace(/:ro$/, "")).filter(Boolean);
    return {
      name: String(i.name ?? i.Name ?? i.id ?? "?"),
      status: String(i.status ?? i.state ?? i.Status ?? ""),
      agent: String(i.agent ?? i.Agent ?? "").toLowerCase(),
      workspace: list[0] ?? "",
    };
  });
}

// sbx prints WARN lines on stderr even when it works.
const message = (r) => `${r.stderr}\n${r.stdout}`.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("WARN")).slice(0, 3).join(" · ");

export default class QuickDockerSbx extends View {
  init(_props, cx) {
    this.skipPrompts = false;
    this.AGENTS = AGENTS;
    this.sel = 0;
    this.selKey = null; // the selected entry (see ui.js); `sel` is its last position
    this.cmdSel = 0;
    this.ring = "list"; // which stop has the (virtual) keyboard focus: see ui.js
    this.lastList = "list";
    this.changing = false;
    this.installed = null;
    this.showAll = false;
    this.list = null;
    this.error = null; // from an action; stays until the next one
    this.listError = null; // from `sbx ls`; every refresh sets or clears it
    this.login = false;
    this.busy = null;
    this.confirm = null;
    // Tab / Shift+Tab are ours while the dialog is open (see ui.js); the context keeps them off everything else.
    cx.bind_keys([
      { keystroke: "tab", action: "herdr-quick-docker-sbx.next", context: "QuickDockerSbx" },
      { keystroke: "shift-tab", action: "herdr-quick-docker-sbx.prev", context: "QuickDockerSbx" },
    ]);
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.every(5000, (cx) => this.refresh(cx));
    this.refresh(cx);
    // Which agents this computer has; until it answers (or if it fails) every agent shows.
    cx.spawn(async (cx) => {
      try { this.installed = new Set((await knownAgents()).filter((a) => a.installed).map((a) => a.key)); }
      catch { this.installed = null; }
      cx.notify();
    });
  }

  // Agents to offer: installed here, Shell, or already having a sandbox in this workspace.
  agents(workspace) {
    if (this.showAll || !this.installed) return AGENTS;
    return AGENTS.filter((a) => a.id === "shell" || this.installed.has(a.id) || (workspace && this.box(a, workspace)));
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sbx", ["ls", "--json"]);
        if (r.code !== 0) {
          this.login = /not signed in|sbx login/i.test(`${r.stderr}${r.stdout}`);
          this.listError = this.login ? "Not signed in to Docker." : message(r) || `sbx ls failed (exit ${r.code})`;
          this.list = null;
        } else {
          this.list = parseList(r.stdout);
          this.listError = null;
          this.login = false;
        }
      } catch (e) {
        this.list = null;
        this.login = false;
        this.listError = `Could not run sbx: ${e}. Install Docker Sandboxes and make sure sbx is on your PATH.`;
      }
      cx.notify();
    });
  }

  space() { return spaces().find((s) => s.active); }

  // Where the agent starts: the space's live folder (focused terminal first).
  project() {
    const s = this.space();
    if (!s) return null;
    const tabs = new Set((s.tabs ?? []).map((t) => t.id));
    const here = panes().filter((p) => tabs.has(p.tab) && p.cwd);
    return (here.find((p) => p.focused) ?? here[0])?.cwd || s.folder || null;
  }

  // The chosen workspace while it holds the project, else the sandbox workspace that does (longest wins).
  workspace(project) {
    const s = this.space();
    const chosen = s && shared(MAP)?.[s.id]?.workspace;
    if (chosen && within(project, chosen)) return chosen;
    return (this.list ?? []).map((b) => b.workspace)
      .filter((w) => usable(w) && within(project, w))
      .sort((a, b) => norm(b).length - norm(a).length)[0] ?? null;
  }

  // Every workspace worth offering for this project: the chosen one, those with sandboxes,
  // then the project's folder and each one above it, up to (not including) home.
  candidates(project, current) {
    const up = [];
    for (let d = project; usable(d) && within(project, d) && up.length < 6; d = parentOf(d)) {
      up.push(d);
      if (parentOf(d) === d) break;
    }
    const all = [current, ...(this.list ?? []).map((b) => b.workspace), ...up];
    const seen = new Set();
    return all.filter((w) => usable(w) && within(project, w) && !seen.has(norm(w)) && seen.add(norm(w)));
  }

  // The sandbox made for this agent in this workspace.
  own(agent, workspace) {
    return (this.list ?? []).find((b) => norm(b.workspace) === norm(workspace) && (b.agent === agent.id || (!b.agent && b.name.startsWith(`${agent.id}-`))));
  }

  // The sandbox an agent row uses. Shell borrows any sandbox over the workspace (a running one
  // first), so bash lands in the same box as the agents; it only gets its own when none exists.
  box(agent, workspace) {
    const own = this.own(agent, workspace);
    if (own || agent.id !== "shell") return own;
    const all = (this.list ?? []).filter((b) => norm(b.workspace) === norm(workspace));
    return all.find((b) => /running|up\b/i.test(b.status)) ?? all[0];
  }

  choose(cx, workspace) {
    const s = this.space();
    if (!s) return;
    const next = { ...shared(MAP) };
    if (workspace) next[s.id] = { workspace };
    else delete next[s.id];
    setShared(MAP, next);
    this.error = null;
    cx.notify();
  }

  pick(cx, project) {
    cx.spawn(async (cx) => {
      const f = await pickFolder({ prompt: "Sandbox workspace" });
      if (!f) return;
      if (!usable(f) || !within(project, f)) this.error = `${f} doesn't contain this space's folder, so agents couldn't start there.`;
      else this.choose(cx, f);
      cx.notify();
    });
  }

  // `sbx exec` runs in the project folder; the sandbox mounts the workspace at the same path.
  // In a new tab, or typed into the focused terminal (which must be a shell, not an agent).
  // `mode`: "tab" (new tab), "here" (typed into the focused terminal) or "split" (new pane to the right).
  // A launch that goes ahead becomes the remembered mode (what plain Enter uses next time).
  mode() { const m = shared(MODE); return m === "here" || m === "split" ? m : "tab"; }

  launch(cx, agent, sb, project, mode = this.mode()) {
    const flags = this.skipPrompts ? agent.args : [];
    const argv = ["sbx", "exec", "-it", "-w", project, sb.name, agent.cmd, ...flags];
    if (mode === "split") {
      setShared(MODE, mode);
      run("pane.split", { direction: "right", argv });
      closeOverlay(props()?.overlay);
      return;
    }
    if (mode !== "here") {
      setShared(MODE, "tab");
      run("tab.new", { name: `${agent.title} (sbx)`, space: this.space()?.id, folder: project, argv });
      closeOverlay(props()?.overlay);
      return;
    }
    const term = focused()?.terminal;
    if (!term) { this.error = "No terminal is focused here; open it in a new tab instead."; cx.notify(); return; }
    if (agents().some((a) => a.address === term)) { this.error = "That terminal is running an agent; open it in a new tab instead."; cx.notify(); return; }
    this.busy = "send";
    this.error = null;
    cx.notify();
    // Send before closing: closing the dialog stops this copy's tasks.
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", term, argv.map(quote).join(" ")]);
        if (r.code !== 0) this.error = message(r) || `hc send failed (exit ${r.code})`;
        else { setShared(MODE, "here"); closeOverlay(props()?.overlay); }
      } catch (e) {
        this.error = `Could not run hc: ${e}`;
      }
      this.busy = null;
      cx.notify();
    });
  }

  // Make a sandbox for this agent over the workspace (never starts it).
  create(cx, agent, workspace) {
    this.busy = `create:${agent.id}`;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sbx", ["create", "--no-progress", agent.id, workspace], { timeout: 600000 });
        if (r.code !== 0) this.error = message(r) || `sbx create failed (exit ${r.code})`;
      } catch (e) {
        this.error = `Could not run sbx: ${e}`;
      }
      this.busy = null;
      this.refresh(cx);
      cx.notify();
    });
  }

  act(cx, verb, sb) {
    this.busy = `${verb}:${sb.name}`;
    this.error = null;
    this.confirm = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sbx", verb === "rm" ? ["rm", "--force", sb.name] : ["stop", sb.name]);
        if (r.code !== 0) this.error = message(r) || `sbx ${verb} failed (exit ${r.code})`;
      } catch (e) {
        this.error = `Could not run sbx: ${e}`;
      }
      this.busy = null;
      this.refresh(cx);
      cx.notify();
    });
  }

  button(id, label, onClick, { primary = false, danger = false, enabled = true, focused = false } = {}) {
    const t = theme();
    return h_flex().id(id).h(26).px(11).items_center().flex_none().rounded(7).border_1()
      .border_color(focused ? t.accent : danger ? t.blocked : primary ? t.solid : t.input).when(focused, (el) => el.border_2()).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : danger ? t.blocked : t.foreground)
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick))
      .when(!enabled, (el) => el.opacity(0.5))
      .child(label);
  }

  render(cx) { return renderDialog(this, cx); }
}

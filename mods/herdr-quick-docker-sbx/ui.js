// The dialog: sandboxes on the left, the selected sandbox's detail and the commands it can run on
// the right. Keyboard model (a "virtual focus ring": the dialog keeps the real keyboard focus and
// draws which stop is focused, in v.ring):
//   Tab / Shift+Tab   walk the stops: workspace buttons -> sandbox list -> command list -> the
//                     selected command's Tab / Here / Split buttons -> Stop -> Delete -> Skip prompts
//   Up / Down         move inside the focused list;  Left / Right  jump between the two lists
//   Enter             acts on the focused stop. In a list it runs the highlighted command with the
//                     remembered mode (the last mode button pressed); on a button it presses it.
//   Esc               on a button, back to the list; on a list, closes the dialog
// Clicking a command row only selects it; only the mode buttons launch. The handlers (launch,
// create, act, pick, choose) live in main.js; this file renders and routes keys.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, run, closeOverlay, home, shared, window } from "herdr";

const MAP = "herdr-quick-docker-sbx.map";
const MODE_NAME = { tab: "new tab", here: "this terminal", split: "split right" };

const norm = (p) => {
  const s = String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return window()?.platform === "windows" ? s.toLowerCase() : s;
};
const baseOf = (p) => String(p).replace(/[\\/]+$/, "").split(/[\\/]/).pop() || String(p);
const isRunning = (sb) => /running|up\b/i.test(sb.status);
const keyOf = (it) => it.kind === "sb" ? `sb:${it.sb.name}` : `new:${it.agent.id}`;

// Text as shown, with the home folder as "~". Display only: commands keep the real path.
const tilde = (text) => {
  const h = String(home() ?? "").replace(/[\\/]+$/, "");
  if (!h) return String(text);
  const pattern = h.split(/[\\/]/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\\\/]");
  return String(text).replace(new RegExp(`${pattern}(?![\\w.-])`, window()?.platform === "windows" ? "gi" : "g"), "~");
};

function context(v) {
  const space = v.space();
  const project = v.project();
  const remote = Boolean(space?.machine);
  const workspace = project && !remote ? v.workspace(project) : null;
  const sbs = workspace
    ? (v.list ?? []).filter((b) => norm(b.workspace) === norm(workspace))
        .sort((a, b) => Number(isRunning(b)) - Number(isRunning(a)) || a.name.localeCompare(b.name))
    : [];
  const shell = v.AGENTS.find((a) => a.id === "shell");
  const defOf = (sb) => v.AGENTS.find((a) => a.id === sb.agent) ?? v.AGENTS.find((a) => sb.name.startsWith(`${a.id}-`)) ?? null;
  // New sandboxes: one per agent that has none here. bash is in every sandbox, so no shell entry.
  const missing = workspace ? v.agents(workspace).filter((a) => a.id !== "shell" && !v.own(a, workspace)) : [];
  const saved = space && shared(MAP)?.[space.id]?.workspace;
  const explicit = Boolean(saved && workspace && norm(saved) === norm(workspace)); // a saved choice that's in use
  return { space, project, remote, workspace, sbs, shell, defOf, missing, explicit };
}

export function renderDialog(v, cx) {
  const t = theme();
  const c = context(v);
  // Folder pills on request, or once the list has loaded and no workspace covers the project.
  const open = v.changing || (!c.workspace && Boolean(v.list));
  const loaded = Boolean(v.list) && Boolean(c.workspace) && !c.remote;
  const error = v.listError ?? v.error;

  const items = [...c.sbs.map((sb) => ({ kind: "sb", sb })), ...c.missing.map((agent) => ({ kind: "new", agent }))];
  // The selection follows its entry, not its position: the list re-sorts as sandboxes start and stop.
  let i = items.findIndex((it) => keyOf(it) === v.selKey);
  if (i < 0 && v.selKey?.startsWith("new:")) i = items.findIndex((it) => it.kind === "sb" && c.defOf(it.sb)?.id === v.selKey.slice(4));
  if (i < 0) i = Math.max(0, Math.min(v.sel, items.length - 1));
  const cur = loaded ? items[i] : null;
  if (cur) { v.sel = i; v.selKey = keyOf(cur); }
  const busy = Boolean(v.busy);
  const mode = v.mode();

  // What the selected sandbox can run: its own agent and bash (a sandbox only ships its own agent;
  // another agent means another sandbox).
  const cmds = [];
  if (cur?.kind === "sb") {
    const own = c.defOf(cur.sb);
    if (own && own.id !== "shell") cmds.push({ def: own, note: "this sandbox's agent" });
    cmds.push({ def: c.shell, note: "a shell in the sandbox" });
  }
  const ci = Math.min(v.cmdSel, Math.max(0, cmds.length - 1));
  const start = (cx, def, m = mode) => { if (!busy && cur?.kind === "sb" && def) v.launch(cx, def, cur.sb, c.project, m); };
  const move = (n) => { v.sel = n; v.selKey = items[n] ? keyOf(items[n]) : null; v.cmdSel = 0; v.confirm = null; };

  // ---- the stops, in Tab order, each with what Enter does there (lists have no action of their own)
  const act = {};
  const order = [];
  const reg = (id, fn) => { act[id] = fn; order.push(id); };
  if (!c.remote) {
    if (c.explicit) reg("auto", (cx) => { v.choose(cx, null); v.changing = false; });
    if (c.workspace || !open) reg("change", (cx) => { v.changing = !v.changing; cx.notify(); });
    if (open) {
      for (const w of v.candidates(c.project, c.workspace)) reg(`ws:${w}`, (cx) => { v.choose(cx, w); v.changing = false; });
      reg("choose", (cx) => v.pick(cx, c.project));
    }
  }
  if (v.listError && v.login) reg("login", () => { run("tab.new", { name: "sbx login", argv: ["sbx", "login"] }); closeOverlay(props()?.overlay); });
  if (loaded) {
    reg("list", null);
    if (cur?.kind === "sb") {
      reg("cmds", null);
      for (const m of ["tab", "here", "split"]) reg(`mode:${m}`, (cx) => start(cx, cmds[ci]?.def, m));
      if (isRunning(cur.sb)) reg("stop", (cx) => v.act(cx, "stop", cur.sb));
      reg("delete", (cx) => { if (v.confirm === cur.sb.name) v.act(cx, "rm", cur.sb); else { v.confirm = cur.sb.name; cx.notify(); } });
    } else if (cur?.kind === "new") {
      reg("create", (cx) => { if (!busy) v.create(cx, cur.agent, c.workspace); });
    }
  }
  reg("skip", (cx) => { v.skipPrompts = !v.skipPrompts; cx.notify(); });

  const ring = order.includes(v.ring) ? v.ring : order.includes("list") ? "list" : order[0];
  const isList = ring === "list" || ring === "cmds";
  const setRing = (id) => { v.ring = id; if (id === "list" || id === "cmds") v.lastList = id; };
  // A click moves the ring there and presses it, like Enter would.
  const fire = (id, cx) => { setRing(id); act[id]?.(cx); cx.notify(); };
  const f = (id) => ring === id;

  // ---- the workspace line (folder pills only on request, or when none covers the project)
  const chip = (w) => {
    const on = c.workspace && norm(w) === norm(c.workspace);
    const foc = f(`ws:${w}`);
    return h_flex().id(`ws-${w}`).h(24).px(10).items_center().rounded(12).border_1().when(foc, (el) => el.border_2()).cursor_pointer().flex_none().text_size(12)
      .border_color(foc || on ? t.accent : t.border).bg(on ? t.selected : t.raised).text_color(on ? t.foreground : t.muted)
      .hover((s) => s.bg(t.selected)).on_click((_e, cx) => fire(`ws:${w}`, cx)).child(baseOf(w));
  };
  const workspaceLine = () => v_flex().gap(6).flex_none()
    .child(h_flex().gap(8).items_center()
      .child(div().text_size(11).font_semibold().text_color(t.muted).child("Workspace"))
      .child(div().font_semibold().text_color(c.workspace ? t.foreground : t.accent).child(c.workspace ? baseOf(c.workspace) : "none yet"))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(tilde(c.workspace ? `${c.workspace} · agents start in ${c.project}` : `agents start in ${c.project}`)))
      .when(c.explicit, (el) => el.child(v.button("auto", "Auto", (_e, cx) => fire("auto", cx), { focused: f("auto") })))
      .child(v.button("change", open && c.workspace ? "Done" : "Change…", (_e, cx) => fire("change", cx), { enabled: Boolean(c.workspace) || !open, focused: f("change") })))
    .when(open, (el) => el.child(h_flex().gap(6).flex_wrap().items_center()
      .children(v.candidates(c.project, c.workspace).map(chip))
      .child(v.button("choose", "Choose…", (_e, cx) => fire("choose", cx), { focused: f("choose") }))))
    .when(!c.workspace && open, (el) => el.child(div().text_size(11).text_color(t.accent).child("Click the folder to share between projects (e.g. the parent), then create a sandbox.")));

  // ---- left: sandboxes (+ new entries)
  const item = (it, n) => {
    const on = n === i;
    const foc = on && ring === "list";
    return h_flex().id(`d-${n}`).h(40).px(10).gap(8).items_center().flex_none().rounded(7).cursor_pointer().border_1()
      .border_color(foc ? t.accent : t.popover).bg(on ? t.selected : t.popover).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { move(n); setRing("list"); cx.notify(); })
      .child(it.kind === "sb"
        ? div().w(8).h(8).flex_none().rounded(4).bg(isRunning(it.sb) ? t.working : t.dim)
        : div().w(8).flex_none().text_color(t.accent).child("+"))
      .child(it.kind === "sb"
        ? v_flex().flex_1().min_w(0)
          .child(div().truncate().text_color(t.foreground).child(it.sb.name))
          .child(div().truncate().text_size(11).text_color(t.dim).child(it.sb.status))
        : div().flex_1().min_w(0).truncate().text_color(t.accent).child(`new ${it.agent.id} sandbox`));
  };
  const left = v_flex().w(210).flex_none().min_h(0).h_full().justify_start().gap(2).overflow_y_scrollbar().children(items.map(item));

  // ---- right: the selected sandbox's detail, its commands, and Stop / Delete
  const field = (label, value) => h_flex().gap(8).text_size(12)
    .child(div().w(70).flex_none().text_color(t.dim).child(label)).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(tilde(value)));
  const cmdRow = (cm, n) => {
    const sel = n === ci;
    const foc = sel && ring === "cmds";
    const mini = (m, label) => v.button(`mode-${m}-${n}`, label, (_e, cx) => fire(`mode:${m}`, cx), { primary: m === mode, focused: f(`mode:${m}`), enabled: !busy });
    return h_flex().id(`dc-${n}`).h(36).px(10).gap(8).items_center().flex_none().rounded(7).cursor_pointer()
      .bg(sel ? t.selected : t.surface).border_1().border_color(foc ? t.accent : sel ? t.border : t.surface)
      .hover((s) => s.bg(sel ? t.selected : t.hover))
      .on_click((_e, cx) => { v.cmdSel = n; setRing("cmds"); cx.notify(); }) // selects only; the mode buttons launch
      .child(div().w(90).flex_none().font_semibold().text_color(t.foreground).child(cm.def.cmd))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(cm.note))
      .when(sel, (el) => el.child(mini("tab", "Tab")).child(mini("here", "Here")).child(mini("split", "Split →")));
  };

  let right;
  if (cur?.kind === "sb") {
    const sb = cur.sb;
    const def = c.defOf(sb);
    right = v_flex().flex_1().min_w(0).min_h(0).h_full().gap(12).p(14).rounded(9).bg(t.popover).border_1().border_color(t.border)
      .child(v_flex().gap(3)
        .child(div().text_size(17).font_semibold().text_color(t.foreground).child(sb.name))
        .child(h_flex().gap(6).items_center().child(div().w(8).h(8).rounded(4).bg(isRunning(sb) ? t.working : t.dim)).child(div().text_color(t.muted).child(sb.status))))
      .child(v_flex().gap(4)
        .child(field("Agent", def?.title ?? (sb.agent || "unknown")))
        .child(field("Mounts", sb.workspace))
        .child(field("Starts in", c.project)))
      .child(v_flex().flex_1().min_h(0).gap(4)
        .child(div().text_size(11).font_semibold().text_color(t.muted).child("Run in this sandbox"))
        .child(v_flex().flex_1().min_h(0).gap(3).overflow_y_scrollbar().children(cmds.map(cmdRow))))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(11).text_color(t.dim).child(isRunning(sb) ? "Running" : "Stopped · starts on first run"))
        .when(isRunning(sb), (el) => el.child(v.button("d-stop", "Stop", (_e, cx) => fire("stop", cx), { enabled: !busy, focused: f("stop") })))
        .child(v.confirm === sb.name
          ? v.button("d-rm", "Really delete?", (_e, cx) => fire("delete", cx), { danger: true, enabled: !busy, focused: f("delete") })
          : v.button("d-rm", "Delete", (_e, cx) => fire("delete", cx), { enabled: !busy, focused: f("delete") })));
  } else if (cur?.kind === "new") {
    right = v_flex().flex_1().min_w(0).gap(12).p(14).rounded(9).bg(t.popover).border_1().border_color(t.border)
      .child(div().text_size(17).font_semibold().text_color(t.foreground).child(`New ${cur.agent.title} sandbox`))
      .child(div().text_color(t.muted).child(tilde(`sbx create ${cur.agent.id} ${c.workspace}`)))
      .child(div().text_size(11).text_color(t.dim).child("Creates the sandbox over this workspace; it does not start anything."))
      .child(h_flex().child(v.button("d-create", v.busy === `create:${cur.agent.id}` ? "Creating…" : "Create", (_e, cx) => fire("create", cx), { primary: true, enabled: !busy, focused: f("create") })));
  } else {
    right = v_flex().flex_1().p(14).child(div().text_color(t.dim).child(c.workspace ? "No sandboxes over this workspace yet." : "Choose a workspace first."));
  }

  const hint = isList
    ? `↑↓ choose · ←→ switch list · ⏎ run (${MODE_NAME[mode]}) · Tab buttons · Esc close`
    : "⏎ press · Tab next · Esc back";

  // ---- keys
  // Tab is bound to the window's focus_next, which would move the real keyboard focus out of the
  // dialog; main.js binds Tab / Shift+Tab to our own actions inside the "QuickDockerSbx" key context.
  const tabBy = (by, cx) => {
    const n = order.length;
    setRing(order[(order.indexOf(ring) + by + n) % n]);
    v.handle.focus(); // keep the real focus on the dialog whatever happened to it
    cx.notify();
  };
  const onKey = (e, cx) => {
    if (e.key === "tab") { tabBy(e.modifiers.shift ? -1 : 1, cx); return true; }
    if (ring === "list" && cur) {
      if (e.key === "up" || e.key === "down") { move(Math.max(0, Math.min(items.length - 1, i + (e.key === "up" ? -1 : 1)))); cx.notify(); return true; }
      if (e.key === "right" && cur.kind === "sb") { setRing("cmds"); cx.notify(); return true; }
      if (e.key === "enter") {
        if (cur.kind === "new") act.create(cx);
        else start(cx, cmds[0]?.def); // the default command: the sandbox's agent, else bash
        return true;
      }
      return false;
    }
    if (ring === "cmds" && cur) {
      if (e.key === "up" || e.key === "down") { v.cmdSel = Math.max(0, Math.min(cmds.length - 1, ci + (e.key === "up" ? -1 : 1))); cx.notify(); return true; }
      if (e.key === "left") { setRing("list"); cx.notify(); return true; }
      if (e.key === "enter") { start(cx, cmds[ci]?.def); return true; }
      return false;
    }
    if ((e.key === "enter" || e.key === "space" || e.key === " ") && act[ring]) { act[ring](cx); cx.notify(); return true; }
    return false;
  };

  return v_flex().id("herdr-quick-docker-sbx").key_context("QuickDockerSbx").track_focus(v.handle)
    .on_action("herdr-quick-docker-sbx.next", (_e, cx) => tabBy(1, cx))
    .on_action("herdr-quick-docker-sbx.prev", (_e, cx) => tabBy(-1, cx))
    .size_full().min_h(0).p(18).gap(10).bg(t.popover).text_size(13)
    .on_key_down((raw, cx) => {
      // Arrow names may be spelled "left" or "arrowleft": compare normalised.
      const e = { key: String(raw.key).toLowerCase().replace(/^arrow/, ""), keystroke: raw.keystroke, modifiers: raw.modifiers };
      if (e.key === "escape") {
        cx.stop_propagation();
        if (!isList) { v.ring = v.lastList === "cmds" && cur?.kind === "sb" ? "cmds" : "list"; cx.notify(); } // a button: back to the list
        else closeOverlay(props()?.overlay);
        return;
      }
      if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
      if (onKey(e, cx)) cx.stop_propagation();
    })
    .child(h_flex().items_center()
      .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child(c.space ? `Sandboxes · ${c.space.name}` : "Sandboxes"))
      .child(div().text_size(11).text_color(t.dim).child("Esc")))
    .child(c.remote ? div().text_color(t.muted).child("This space is on another machine; sandboxes run locally.") : workspaceLine())
    .when(Boolean(error), (el) => el.child(h_flex().gap(8).items_center().px(10).py(7).rounded(7).bg(t.raised).text_color(t.blocked).text_size(12).flex_none()
      .child(div().flex_1().child(tilde(error)))
      .when(Boolean(v.listError) && v.login,(el) => el.child(v.button("login", "sbx login", (_e, cx) => fire("login", cx), { focused: f("login") })))))
    .child(v_flex().flex_1().min_h(0)
      .child(v.list === null && !v.listError ?div().p(10).text_color(t.dim).child("Checking sandboxes…") : h_flex().flex_1().min_h(0).gap(12).items_stretch().child(left).child(right)))
    .child(h_flex().gap(10).items_center().flex_none()
      .child(h_flex().id("skip").gap(6).items_center().cursor_pointer().on_click((_e, cx) => fire("skip", cx))
        .child(div().w(13).h(13).flex_none().rounded(3).border_1().when(f("skip"), (el) => el.border_2()).border_color(f("skip") ? t.accent : t.input).bg(v.skipPrompts ? t.accent : t.raised))
        .child(div().text_size(11).text_color(t.muted).child("Skip permission prompts")))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).child(hint)));
}

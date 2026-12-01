# herdr-mods

Mods for the [Herdr](https://herdr.dev) app.

## [Docker Sandboxes Switcher](herdr-quick-docker-sbx/)

Press `cmd-shift-s` to see the [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) that cover the current space's folder, then run the sandbox's agent or `bash` in it: in a new tab, a split or the current terminal.

**Install:** give your agent the link to the [`herdr-quick-docker-sbx`](herdr-quick-docker-sbx/) folder and ask it to add the mod. The [recipe](herdr-quick-docker-sbx/RECIPE.md) describes how it behaves.

**Needs:** the `sbx` CLI, signed in. Tested on macOS only.

**Runs on your computer:** `sbx ls`, `sbx create`, `sbx stop`, `sbx rm --force` (after you confirm), `sbx login`, `sbx exec`, and `hc send` (types the command into the focused terminal and presses Enter).

This is an unofficial mod, not affiliated with or endorsed by Docker.

## License

[MIT](LICENSE)

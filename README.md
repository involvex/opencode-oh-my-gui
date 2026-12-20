# @involvex/oh-my-gui

OpenCode server plugin with native Rune desktop UI: session dashboard (context, agents, hooks, jobs, stats, info), Appearance themes, and a panel toggle command.

The desktop UI lives in `gui/` (Rune Psychoscript plugin, id `oh-my-rune`) and is resolved from this package via the `./gui-experimental` export — one install delivers the server plugin and the desktop UI together. No separate UI install, no build step.

**Requires OpenCode Desktop (native/Rune build) / `@opencode/plugin` ≥ 2.4.3.**

## Installation

Add to your `opencode.jsonc` (Desktop) or `opencode.json`:

```json
{
	"$schema": "https://opencode.ai/config.json",
	"plugins": [{ "package": "@involvex/oh-my-gui@latest" }]
}
```

OpenCode installs the plugin on next launch. V2 shape is `{ "package", "options" }` (not the old `["pkg", opts]` tuple).

This plugin does **not** open its own HTTP socket — OpenCode's service / `opencode serve` does. Configure hostname and port with `opencode service set` or a top-level `server` block. Optional plugin `hostname` / `port` / `url` values are only for your own tooling; leave `contributeServer` false (default).

### Load from source

```bash
bun run setup
```

Installs deps if needed, then adds this package to `~/.config/opencode/opencode.json` via an absolute `file:///` path. Restart OpenCode Desktop afterward.

```bash
bun run unregister
```

## Desktop UI (Rune)

The `gui/` folder is a Rune window-half plugin (`plugin.toml`, id `oh-my-rune`, contract 1.22) loaded directly from this package — no build step. See the [plugin guide](https://github.com/anomalyco/opencode/blob/dev/packages/desktop/crates/opencode-plugin-spec/docs/writing-a-plugin.md).

### Side panel

Side panel (default width 380px) with tab strip: **Context**, **Agents**, **Hooks**, **Jobs**, **Stats**, **Info**. Auto-open on new session tabs is on by default (Settings → Oh My Rune).

| Open with          | Notes                        |
| ------------------ | ---------------------------- |
| Session panel menu | **Oh My GUI** (single entry) |
| `Mod+Shift+G`      | Toggle                       |
| `/omg`             | Slash command                |

### Themes

`AddTheme` entries in **Settings → Appearance**:

- **oh-my-rune: Oh My GUI**
- **oh-my-rune: Dawn**
- **oh-my-rune: Hacker**
- **oh-my-rune: Hacker AMOLED**

### Settings

**Settings → Oh My Rune** — tab visibility, Stats range (Today / 7d / 30d), and auto-open on new sessions.

### Not ported (Electron-only)

Composer pills, titlebar item, session header chip, location menu, View/Help menu, code-block action, copy-diagnostics, allowance meters, and compaction detail never left the old Electron bundle and have no Rune equivalent wired yet.

## What’s in the dashboard

**Context** — Live usage bar from the desktop session store when available, plus the token breakdown estimate, provider tokens, and session health from this package's `DashboardRpc` (`overview`, `context`, `health`).

**Jobs** — Live `background` tasks plus history from `GET /api/experimental/job`, and automations from `GET /api/experimental/automation` with **Run now** / Pause / Resume / Delete. Called over the OpenCode REST API directly, so no server changes are needed.

**Workspace stats** — Stats tab calls `GET /api/experimental/session/stats` for Today / 7 days / 30 days with tool detail: sessions, prompts, steps, cost, tokens, models, tools, activity.

**Other** — Agents, Hooks (tool/fork/compaction/shell log), and Info (overview + health) read the `DashboardRpc` methods registered by the server half in `src/index.ts`.

## Development

```bash
bun install
bun typecheck
bun dev              # OpenCode CLI with the server plugin from source
```

To try the desktop UI from source: `opencode-desktop --plugin-dir ./gui`. Installed for every launch via the plugins folder; first run asks for trust.

### Layout

```
src/
  index.ts           # Server plugin (hooks + DashboardRpc)
  options.ts         # Plugin options (hostname/port/url/contributeServer)
  rpc.ts             # DashboardRpc contract (overview/agents/context/hooks/health/config)
gui/                 # Rune desktop UI (id oh-my-rune, contract 1.22, no build step)
  plugin.toml
  init.js            # window half: panel, settings, themes, command
  panel.js           # tab strip + Agents/Hooks/Info
  context.js         # Context tab (usage / breakdown / health)
  jobs.js            # Jobs tab (REST: job list + automations)
  stats.js           # Stats tab (REST: session stats)
  themes.js          # AddTheme ports of the Oh My GUI themes
  rpc.js             # DashboardRpc HTTP helper
  format.js
  locales/en.json
```

## Publishing

```bash
npm publish
```

## Resources

- [GUI plugins](https://opencode.ai/docs/build/plugins/gui/)
- [Plugins](https://opencode.ai/docs/build/plugins)
- [SDK](https://opencode.ai/docs/sdk)
- [Ecosystem](https://opencode.ai/docs/ecosystem/#plugins)
- [OpenCode Discord](https://opencode.ai/discord)
- [Repository](https://github.com/involvex/opencode-oh-my-gui)

## License

MIT

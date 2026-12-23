# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

## This repo

- **Keep anything derived from `openclaw.json` reactive.** OpenClaw rewrites the file at runtime (`/model` in chat changes `agents.defaults.model`), so an action is never its only writer.
- **Don't reintroduce `dangerouslyDisableDeviceAuth` or `allowInsecureAuth`.** Upstream retired them and doctor strips them; `approve-devices` is how a browser gets past "Approve this browser".
- **Keep `gateway.trustedProxies` derived from the bridge address in `main.ts`.** A hard-coded value breaks when the address moves, and OpenClaw then answers the whole UI with `403 proxy_attribution_required`.
- **Raise the `login-to-os` task only from `installTasks`, as `optional`, and keep `--allow-unconfigured` on the gateway.** The task grants root-equivalent server control, and a task raised from `main` returns on every start after the owner dismisses it; the flag is what lets the UI start and show what is missing.
- **Don't write `agents.defaults.heartbeat`.** OpenClaw 2026.11 retired it and rejects the whole config over the key; the daily snapshot is an automation with a command payload (`snapshotAutomation.ts`).
- **Never write into an agent's workspace.** `SOUL.md`, `IDENTITY.md` and `MEMORY.md` are the owner's and the agent's, and owners replace them. What the agent must know about StartOS goes in `guidance/STARTOS.md`, which `guidance.ts` has the Agent Guidance plugin append to every agent's prompt; server state goes in `.startos/server-state.md`, written only by `bin/server-state.mjs`: the package and the daily automation both run that script, so the snapshot never costs a model turn.
- **Gate the server snapshot and its automation on `hasStartOsAccess`.** Without the owner's Login to StartOS every `start-cli` command fails, and an ungated snapshot is a file of errors. Change or remove only an automation still exactly as the package wrote it (its command, or the pre-2026.12.13 prompt), and identify it by declaration key or that exact prompt, never by name.
- **A channel behind a gated bridge dials `bridge-proxy` on loopback, never the bridge address.** StartOS answers the bridge address with `401` without the key the proxy adds; a new one is a `GatedBridge` and a route in `main.ts`.
- **Run `openclaw plugins` or `doctor` only with the service stopped, through `runOpenclawCliStopped`.** Each subcontainer has its own PID namespace, and from another one OpenClaw refuses to touch state while the gateway holds its lock; `devices` and `cron` go through the gateway and work beside it. It also hands `/data` to `node` first: before the first start the `chown` oneshot has never run, and the CLI cannot create its lock under a root-owned state dir.
- **`configureSynapse.ts` is unfinished and not registered in `actions/index.ts`.** Don't document or enable it without testing.
- **Mount shared volumes at `/mnt/volumes/<name>`, never under `/data`.** That is the path the other StartOS packages use, so a path means the same thing in every service. The `chown` oneshot hands everything under `/data` to `node` on every start, and these are the owner's files, used by other services too; a mountpoint on `main` would also take the agent's writes while its volume is offline.

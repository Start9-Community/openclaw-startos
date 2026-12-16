---
name: start-cli
description: Administer the configured StartOS server with the bundled start-cli
metadata:
  { 'openclaw': { 'requires': { 'bins': ['start-cli'] }, 'emoji': '🖥️' } }
user-invocable: false
---

# StartOS administration

Use the server configured by the package. If server authentication is missing or rejected, ask the owner to run **Login to StartOS** from the OpenClaw service dashboard. Never ask for the StartOS master password in chat.

Confirm with the owner before an operation that is disruptive or hard to undo: restarting or shutting down the server, stopping, uninstalling or restoring a service, or changing network settings. After an action, say plainly what happened.

## Find the command

Use `start-cli --help` to find a command group, then run `start-cli <group> --help` or `start-cli <group> <command> --help` for its syntax. Use the help from the bundled binary, not syntax remembered from another version. If a command fails, inspect the message and its help before retrying; do not guess flags or subcommands.

Use `package` for installed services and `registry` for available packages. Check a service's exact package ID and status before acting on it. For package development, use the [StartOS packaging guide](https://docs.start9.com/packaging/) rather than treating a running service container as a packaging workspace.

## Read server state

When `/data/.startos/server-state.md` exists, read it first for a question about the server: it is a snapshot of metrics, installed packages, notifications, network gateways, disks and backup targets, written at each start and refreshed daily. Run `start-cli` for what it lacks, or when current data is wanted.

Use `db dump` for structured, public state on the configured server. Select only the part needed for the request. For example, drive inventory comes from `value.disks` in:

```sh
start-cli db dump --format json --include /disks
```

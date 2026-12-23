<p align="center">
  <img src="icon.svg" alt="OpenClaw Logo" width="21%">
</p>

# OpenClaw on StartOS

> Everything not listed in this document should behave the same as upstream
> OpenClaw. If a feature, setting, or behavior is not mentioned here, the
> upstream documentation is accurate and fully applicable — see the
> Documentation section of `instructions.md` for links.

[OpenClaw](https://github.com/openclaw/openclaw) is a self-hosted AI agent gateway: a web chat and control panel in front of an LLM, reachable from messaging channels, with a workspace and memory of its own. This package runs the gateway, wires it to either a cloud provider or a local model server on the same box, and can — if you ask it to — give the agent administrative control of StartOS itself.

- **Upstream repo:** <https://github.com/openclaw/openclaw>
- **Wrapper repo:** <https://github.com/Start9-Community/openclaw-startos>

---

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

---

## Image and Container Runtime

One image, built here.

| Property      | Value                               |
| ------------- | ----------------------------------- |
| Image         | Built from this repo's `Dockerfile` |
| Architectures | x86_64, aarch64                     |
| Command       | The gateway, bound to the LAN       |

| Subcontainer   | Purpose                                                                         |
| -------------- | ------------------------------------------------------------------------------- |
| `openclaw-sub` | The gateway (`primary`) and, while SimpleX or Signal is enabled, `bridge-proxy` |

**`bridge-proxy` is the second daemon, and it exists because a bridge's address asks for a key.** A bridge service gates its binding with a Bearer token at the OS reverse proxy, and that gate challenges the internal bridge address too. OpenClaw's channel clients take only a URL, so a small loopback reverse proxy (`assets/bridge-proxy/bridge-proxy.mjs`, mounted read-only into the container) listens on `127.0.0.1`, adds `Authorization: Bearer <key>` and forwards both plain requests and WebSocket upgrades to the bridge's address. The key is the one the bridge publishes in `credentials.json` on its `public` volume, which is mounted read-only and re-read on every connection, so a rotated key needs no restart. The daemon runs only while at least one route exists; `primary` requires it when it does.

**The image also installs `start-cli`**, pinned to a version by a build argument. That binary is what lets the agent administer the server when you grant it access, and it is why the container needs StartOS's root certificate.

Two oneshots run before the daemon, and four after it:

| Oneshot                 | When   | Purpose                                                          |
| ----------------------- | ------ | ---------------------------------------------------------------- |
| `install-root-ca`       | Before | Installs StartOS's root CA so the container trusts the OS        |
| `chown`                 | Before | Hands `/data` to the unprivileged user the gateway runs as       |
| `check-simplex-plugin`  | After  | Brings the SimpleX plugin up to the pinned version               |
| `check-signal-plugin`   | After  | Brings the Signal plugin up to the pinned version                |
| `snapshot-automation`   | After  | Adds or removes the daily snapshot automation, by StartOS access |
| `server-state-snapshot` | After  | Runs the snapshot script while StartOS access is granted         |

**One script in the image writes the snapshot**: `/opt/startos/bin/server-state.mjs`, run as the gateway's user. It runs eight `start-cli` commands and publishes the file by rename, and writes nothing unless `start-cli` holds a key. The disk inventory comes from `/disks` in the public StartOS database; the script requests only that subtree, not the rest of the database.

Actions and migrations that run the OpenClaw CLI with the service stopped (Configure SimpleX, Configure Signal, Repair OpenClaw, the update's doctor run) do the same chown first, so they also work on a fresh install before the service has ever started.

**The gateway is started through a one-line shell wrapper** that first runs `openclaw gateway recover-lock`. A gateway that died uncleanly (crash, OOM, power loss) leaves its state lock behind, and from a new container's PID namespace OpenClaw cannot tell the holder is gone, so it would refuse to start. StartOS runs one gateway at a time, so a lock found at start is stale. The migration, Repair OpenClaw and the channel actions clear it the same way before they run the CLI.

**The gateway starts unconfigured on purpose.** It is launched with the flag that allows that, so the interface comes up and shows you what is missing rather than refusing to start.

## Volume and Data Layout

One volume, holding the agent and everything it knows, plus whatever shared volumes the owner grants.

| Volume | Mount Point | Purpose                 |
| ------ | ----------- | ----------------------- |
| `main` | `/data`     | The agent's entire home |

| Path                          | Written by  | Holds                                        |
| ----------------------------- | ----------- | -------------------------------------------- |
| `.openclaw/openclaw.json`     | Actions     | The gateway and agent configuration          |
| `.openclaw/workspace/`        | The agent   | The agent's identity, memory, and files      |
| `.startos/server-state.md`    | The package | The server snapshot, while access is granted |
| `.startos/auth-profiles.json` | An action   | Provider API keys                            |
| `.startos/config.yaml`        | The package | Where `start-cli` points                     |
| `simplex.json`                | An action   | Whether SimpleX file exchange is on          |
| `signal.json`                 | An action   | Whether the Signal channel is on             |

**The package does not maintain workspace files.** `SOUL.md`, `IDENTITY.md`, `MEMORY.md` and everything else in a workspace belong to OpenClaw and the owner. Apart from the one-time migration of package content described below, the package leaves them alone. OpenClaw creates its own defaults for a workspace that lacks them.

**What the agent needs to know about StartOS reaches it through OpenClaw's Agent Guidance plugin instead.** The image holds one file, `/opt/startos/guidance/STARTOS.md`: what persists, that updates and setup go through StartOS actions, how `start-cli` and the server snapshot work, and where shared folders are. Every start writes `plugins.entries.agent-guidance` in `openclaw.json` to append that file to the system prompt of every configured agent, and adds the plugin to a restrictive `plugins.allow`. OpenClaw marks the text as plugin-injected, not as workspace content.

- **To turn it off,** set `plugins.entries.agent-guidance.enabled` to `false`, or list the plugin in `plugins.deny`; the package then leaves the entry alone.
- **To use the plugin for your own files,** point `config.directory` somewhere else. The package leaves that entry alone too, and the plugin reads one directory, so copy `STARTOS.md` into yours to keep it.
- A new agent gets the guidance from the next start.

**The server snapshot is `.startos/server-state.md`, and it exists only while StartOS access is granted** (Login to StartOS). It holds the server's metrics, time, packages, notifications, gateways, disks and backup targets, so it is an inventory of your server. With access, every start rewrites it and Login to StartOS writes the first one; without access, a start removes it and runs no `start-cli` command, and so does Revoke StartOS Access.

**A daily automation reruns that script as a command**, so the refresh spends no model turn and needs no AI provider. It too exists only with access. The `snapshot-automation` oneshot reconciles it at every start, and the two actions do when the gateway is running:

| Access  | The package's automation                                        | Result                                                                   |
| ------- | --------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Granted | Absent, never added (no `.startos/snapshot-automation`)         | Added (`openclaw cron add --command-argv`, every 24h, delivered nowhere) |
| Granted | Absent, marker present                                          | Left absent: one you removed stays removed                               |
| Granted | Present, an agent turn with the prompt an earlier release wrote | Becomes the command in place; its schedule is kept                       |
| Granted | Present, prompt or command edited                               | Left alone                                                               |
| None    | Present, still as the package wrote it                          | Removed, and the marker with it                                          |
| None    | Present, prompt or command edited                               | Left alone                                                               |

The package recognizes its automation by the declaration key `startos:server-state-snapshot`. For an unkeyed job still carrying the old prompt, it records an unambiguous job ID before conversion, separately from the marker that preserves dismissal. Changing the command leaves the job under the owner's control; changing only its schedule keeps it eligible for conversion.

An older release could convert an unkeyed job without recording its ID. The package leaves those jobs alone: their command is indistinguishable from an owner-created job's. The script does nothing after revocation. Before downgrading to an image without the script, disable that job in Automations.

### Shared volumes

The package declares `sharedVolumes: true`, so StartOS offers it under **System → Shared Volumes** and on the service's own **Shared Volumes** tab. It asks for nothing by itself: each volume the owner grants there is mounted into the gateway's container at `/mnt/volumes/<name>`, read-only or read/write as granted.

| Grant      | Mount      | For the agent                                  |
| ---------- | ---------- | ---------------------------------------------- |
| Read/write | read/write | An ordinary folder                             |
| Read       | read-only  | Readable; a write fails with a read-only error |
| No Access  | none       | The folder is gone                             |

**The agent learns of them from the StartOS guidance**, which tells every agent where granted folders are and to treat them as the owner's files. OpenClaw's file tools are not confined to the workspace by default, so the agent reads and writes there with the same tools it uses everywhere else. A granted volume that could not be mounted shows in the **Shared Volumes** health check.

**`/mnt/volumes/<name>` is the path other StartOS packages mount a granted volume at**, so a path means the same thing in each of them: one the agent reads here is one it can give to another service that holds the same grant.

**Shared-volume grants apply to the whole gateway.** Agents run in one process as one user. OpenClaw's `tools.fs.workspaceOnly` setting restricts its file tools, but these tool policies are not a StartOS per-agent mount boundary. Do not grant the service a volume if some of its agents must not have access.

**They are mounted outside `/data` on purpose.** The `chown` oneshot hands everything under `/data` to `node` on every start; a shared volume holds the owner's files, used by other services too, and is never `chown`ed. Nothing is mounted inside the package's own volume, so nothing is left behind there when a volume goes away.

Granting, revoking, renaming or changing the access of a volume restarts the service, because the mounts are made when its container is created; so does a volume becoming available or unavailable. A rename moves the folder. A granted volume that cannot be mounted — a network share that is offline, an external drive that is unplugged — does not stop the service: the gateway and the other volumes keep working, and the `shared-volumes` health check names what is missing.

The mounts exist only in the gateway's container. Actions that run OpenClaw's CLI in a container of their own (Repair OpenClaw, the plugin installs) do not see them.

## File Models

Four models, each owning a different boundary.

| File                 | Format | Modelled                | Written by                         |
| -------------------- | ------ | ----------------------- | ---------------------------------- |
| `openclaw.json`      | JSON   | Yes — `FileHelper.json` | Actions, init, and OpenClaw itself |
| `auth-profiles.json` | JSON   | Yes — `FileHelper.json` | An action                          |
| `config.yaml`        | YAML   | Yes — `FileHelper.yaml` | `main` and init                    |
| `simplex.json`       | JSON   | Yes — `FileHelper.json` | An action                          |
| `signal.json`        | JSON   | Yes — `FileHelper.json` | An action                          |

**The main configuration is shared with the application, not owned by the package.** OpenClaw edits it too — changing the model from inside the chat writes to the same file — which is why the dependency declaration reads it reactively rather than trusting the action to be the only writer.

**Every key the package models accepts at least what OpenClaw accepts there.** Each write re-parses the whole file through the model, and a modeled key whose value the model rejects is dropped from disk, so a narrower type deletes the user's settings on the next start. Credential fields (`gateway.auth.password`, `models.providers.*.apiKey`, `channels.telegram.botToken`) take a string or a SecretRef object, kept verbatim; the default model may be a bare `provider/model` string. Actions never replace a SecretRef silently: Connect Telegram keeps the stored token when its field is left blank, and Reset Password warns before replacing a ref with plaintext.

Two gateway settings are **pinned** with `z.literal`: the control UI is enabled, and OpenClaw's Host-header origin fallback (`dangerouslyAllowHostHeaderOriginFallback`) is off. In its place, `main` writes `gateway.controlUi.allowedOrigins` every start: the origins of the `ui` interface's enabled addresses except loopback and link-local (the internal bridge, LAN IPs, `.local`, Tor, and any domain you add), read reactively, so adding or removing an address restarts the service with the new list. The bridge origin keeps the list nonempty when every off-box address is disabled: OpenClaw refuses a non-loopback Control UI whose list is empty, and while it stands in a runtime-only localhost list at start, it rejects its own later config writes (such as `/model` in chat) against an empty one. **The list is what admits a domain or Tor origin, and a page on one address calling the gateway on another; it is not OpenClaw's whole origin check.** Independently of it, OpenClaw accepts an origin whose host matches the request's `Host` when that host is a private IP, a `.local` name or a `.ts.net` name, and a loopback origin from a client connecting locally. Any other origin, such as another website's, is refused. `main` also writes `gateway.trustedProxies` every start, set to the bridge address the proxy connects from — without it OpenClaw answers every proxied request with `403 proxy_attribution_required`. What remains in front of the gateway is its password and a one-time approval per browser — see [Network Access and Interfaces](#network-access-and-interfaces).

**API keys are stored in one place and consumed in another.** The action writes them into the auth-profiles file; OpenClaw reads them from the environment. `main` bridges the two at start, so a key added by the action reaches the gateway on the restart that follows. The file is the package's, which is why it lives under `.startos/` and not in OpenClaw's agent directory: a file of that name there is a retired credential source that OpenClaw's doctor archives and that makes the gateway refuse an agent whose own credential store is empty.

The `start-cli` configuration is rewritten at every start with the server's current address, so the agent's administrative tooling follows the box rather than a value recorded at install.

## Dependencies

Six, all optional, and **each active only while it is selected**. All six are declared in `startos/dependencies.ts`, which is the source of truth for their version ranges and health checks.

| Dependency               | Required             | Kind      | Health check  | Why                                 |
| ------------------------ | -------------------- | --------- | ------------- | ----------------------------------- |
| Ollama                   | No — only if chosen  | `running` | `primary`     | Local inference backend             |
| vLLM                     | No — only if chosen  | `running` | `primary`     | Local inference backend             |
| llama.cpp                | No — only if chosen  | `running` | `primary`     | Local inference backend             |
| Maple Proxy              | No — only if chosen  | `running` | `maple-proxy` | Maple's hosted models               |
| SimpleX Websocket Bridge | No — only if enabled | `running` | `websocket`   | Chat and file exchange over SimpleX |
| Signal Messenger Bridge  | No — only if enabled | `running` | `api`         | Chat over Signal                    |

**The inference dependency follows the model you are actually using.** Whether each is active is derived from the primary model and its fallbacks, so selecting a local backend or Maple Proxy adds it and switching to a cloud provider drops it — including when the switch is made from inside the chat rather than through the action. Each is required to be running _and_ passing its own health check, since an unhealthy model server is the same as an absent one.

**A cloud provider needs no dependency at all**, only an API key and internet. That includes Ollama (cloud): OpenClaw's own `ollama-cloud` provider calls `https://ollama.com` directly, separate from the local `ollama` backend.

Local backends are reached over the internal bridge, and their API key is read directly out of the backend's own published volume rather than being asked for again: the `public` volume of vLLM or llama.cpp is mounted read-only into a temporary container and its `credentials.json` read from there. llama.cpp is reached on its key-gated `api-key` host (interface `openai-api`), not on the password-protected Web UI host. Each start re-resolves the address and key of every configured backend of this kind and rewrites them in `openclaw.json` when they changed, so a moved address or rotated key heals on restart.

**Maple Proxy is reached the same way but is not local inference**: it forwards prompts to Maple's hosted enclaves. Its provider ID in `openclaw.json` is `maple` (`maple/<model>`), on host `api-multi`, interface `api`. The default **Maple Proxy** option sets `auth: "none"`, so OpenClaw sends no Bearer header and the proxy uses its own configured key. OpenClaw does not mount the proxy's data or store that key. If the proxy has no key, it rejects the request. Choose **Custom** to send a different key; the action saves it in the `maple:default` profile.

SimpleX is different in kind: enabling it mounts the bridge's file-exchange directories and its `public` volume into this container, resolves the bridge's `ws` binding (`sdk.host.getBridgeAddress`, host `main`, port 5225, plaintext leg) as a `const`, and routes it through the `bridge-proxy` daemon described under [Image and Container Runtime](#image-and-container-runtime). The channel's `wsUrl` is the fixed loopback address `ws://127.0.0.1:5225`; the update migration moves a connection an older release wrote (the bridge address, with `allowUnsafeRemoteWs`) over to it. The bridge version this package requires is the first that publishes the key.

Signal works the same way without the file mounts: Configure Signal sets `channels.signal.transport` to `{ kind: "container", url: "http://127.0.0.1:8080" }`, the bridge's `api` binding (host `main`, port 8080) is a second route on the same `bridge-proxy`, and attachments travel over the bridge's REST API. A `channels.signal` block written by hand before this action existed is left alone until the action is submitted.

## Network Access and Interfaces

One interface.

| Interface | Id   | Type | Port  | Description                    |
| --------- | ---- | ---- | ----- | ------------------------------ |
| Web UI    | `ui` | ui   | 18789 | The chat and the control panel |

Bound on the `ui-multi` MultiHost over HTTP and not masked.

**The gateway password is the gate, and each browser is approved once.** OpenClaw accepts browser origins from this interface's addresses, and same-host origins on private IPs and `.local` names whether listed or not; it refuses other websites (see [File Models](#file-models)). Its device pairing cannot be relaxed. A browser that passes the password is held at "Approve this browser" until the Approve Browser Pairing action admits it, and it then keeps a per-device credential until it is removed in the Web UI's device list. So anyone who can reach this address, knows the password, and can run that action has the agent — and, if StartOS access has been granted, the server. A `critical` task blocks the service from starting until that password is set, so there is no window where it is reachable without one.

Outbound, the gateway talks to whichever provider is configured, to any messaging channel you connect, and — for local backends and SimpleX — to the sibling service over the internal bridge.

## Installation and First-Run Flow

Install creates the agent's directory structure, points `start-cli` at the server, and pins the gateway settings. It then raises **two `critical` tasks**: set a gateway password, and configure an AI provider.

The first visit to the Web UI from any browser ends at "Approve this browser" after the password; running **Approve Browser Pairing** admits it and the page connects on its own.

**Neither can be skipped** — `critical` blocks startup, and an agent with no model and no password is not a usable state.

Install also raises an **`optional`** Login to StartOS task. It is raised at install only, so once dismissed or done it never comes back; the action stays available. Once running, the gateway comes up on its interface; the server snapshot is written only once that task's action has run.

**Granting StartOS access is opt-in and deliberately not a critical task** — see the action below before running it.

**Updating from an older release migrates OpenClaw's state.** The migration runs OpenClaw's own `doctor --fix --non-interactive` against the stopped service, the same repair OpenClaw's updater runs. Steps for older releases run before it, each only when the update starts from a release that needs it: one points an existing SimpleX channel at the loopback proxy, and one older still moves the auth-profiles file out of the agent directory and imports the legacy session store.

Once doctor finishes its state repairs, the migration checks the pins for SimpleX and Signal if configured through StartOS. It attempts to install a pin if the plugin is missing or behind, even after a passing doctor run: doctor can pass without loading a plugin the gateway needs. An install error is logged, and doctor runs again after any install attempt. A plugin still behind its pin gets the startup check's task.

The migration preserves the authored enablement and deny entries for these plugins and their membership in a restrictive plugin allowlist. It installs with `--no-enable` and does not keep Doctor's auto-allowlist edits for these plugins. The gateway still applies OpenClaw's runtime auto-enable rules: it loads the plugin of a configured, enabled channel that a restrictive allowlist leaves out (logging "auto-enabled plugins for this runtime without writing config"), while a deny entry or `enabled: false` keeps it off. Submitting Configure SimpleX or Configure Signal as Enabled is what changes policy: it enables that plugin, adds it to a restrictive allowlist and removes it from the denylist, and touches no other plugin.

A final Doctor failure aborts the update with Doctor's output. StartOS rolls back to the previous package and restores the pre-update volume snapshot when one exists. Repair OpenClaw runs Doctor manually; it does not run separate recovery commands Doctor recommends.

**Updating from a release that wrote into the default agent's workspace hands it back.** Those releases copied `SOUL.md` and `IDENTITY.md` over the owner's on every update and kept the server snapshot in `MEMORY.md`. The update removes a recognizable package snapshot from `MEMORY.md`, preserving text before and after it. A `SOUL.md` identical to one a release shipped is replaced by the same text without its `MEMORY.md` and `start-cli` instructions, which the guidance now carries; it is not deleted, because OpenClaw reports a missing `SOUL.md` to the agent instead of recreating it. An edited `SOUL.md` and any `IDENTITY.md` are left as they are.

**Going back is supported only to releases whose OpenClaw reads the current state databases.** The version files in `startos/versions/` declare which those are, and the manifest publishes the range. A release that leaves the database schemas alone can be gone back from; one that migrates a schema can be only when OpenClaw marks the new schema as readable by the older build. Each step back puts back two things the older OpenClaw does not accept. It reinstalls the Signal plugin build that release shipped with, again with `--no-enable`, because the newer build requires the newer OpenClaw. And it resets `meta.lastTouchedVersion` in `openclaw.json`: OpenClaw records there the release that last wrote the file, and an older gateway refuses to start on a newer stamp. The step back to a release from before the agent guidance also removes the package's guidance entry and the snapshot file, and turns an unchanged snapshot automation back into the agent turn that refreshes `MEMORY.md`, since that image has no snapshot script. It keeps the schedule, and does not restore an automation the owner deleted or change an edited one. If this best-effort restore fails, the downgrade continues; the old image cannot run the snapshot command. That release does not manage Maple Proxy as a provider either. Every release older than the range refuses the migrated databases, so their downgrades stay disabled.

## Actions

Nine actions.

### Set Gateway Password

Generates the password for the web interface and shows it once.

- **What it changes:** the password in the configuration. A password stored as a SecretRef is replaced by the new plaintext one; the action warns first.
- **Cost:** the service restarts.
- **Repeat safety:** each run generates a **new** password and invalidates the old one; once a password exists, the action asks for confirmation before replacing it.

### Configure AI Provider

Chooses the backend — a cloud provider with an API key, or a local model server — plus the model and an optional fallback.

- **What it changes:** the API key in the auth-profiles file, the model selection in the configuration, and for a local backend or Maple Proxy, a provider entry pointing at that service's endpoint on the internal bridge. An existing entry keeps its other model rows.
- **Cost:** the service restarts, and the dependency set changes to match.
- **Repeat safety:** idempotent, pre-filled with the current selection.
- **Choosing a local backend or Maple Proxy makes that package a required dependency**; choosing a cloud provider removes it.
- **Each of those backends takes an API Key choice**: the service's default or **Custom**. **vLLM** and **llama.cpp** use their published keys, **Maple Proxy** uses the key configured in the proxy, and **None** on Ollama uses a placeholder. A custom key is saved as the `<provider>:default` profile and never echoed back; leaving the field blank keeps the saved key. Ollama and Maple entries carrying a manually configured key or SecretRef open on Custom too. Primary and fallback selections on the same provider share a credential; selections of the same model also share its settings.
- **Each also takes three model fields** — context window, reasoning, and image input — because OpenClaw applies nothing it detects about a model (vision, thinking) once the model has a row of its own, and for vLLM and Maple Proxy it detects no context window either. They are pre-filled from the model's row and written back to it as `reasoning`, `image` in `input`, and a context key; every other key on the row is kept. The context key is the one that moves the budget OpenClaw works to: `contextWindow` for vLLM and Maple Proxy, and `contextTokens` for Ollama and llama.cpp, where OpenClaw probes the server and holds the budget at what it found (capped at 32,768 on Ollama) whatever `contextWindow` says. A blank field removes the key, which hands the budget back to that detection, or to OpenClaw's default where there is none.

### Connect Telegram

Enables the Telegram channel with a bot token and a policy for who may direct-message the agent.

- **Leaving the token blank keeps the stored one**, including a SecretRef, so the DM policy can change without re-entering it. A first connection requires a token.

### Connect WhatsApp

Enables the WhatsApp channel with a DM policy and an allow-list of numbers.

- **Requires the service to be running**, since pairing happens against the live gateway.

### Configure SimpleX

Enables the SimpleX channel and its DM policy, and turns file exchange with the bridge on or off.

- **Requires the service to be stopped**, like Configure Signal: OpenClaw's plugin commands read and write state themselves, and from an action's container (a different PID namespace) they are refused while the gateway holds its state lock.

- **What it changes:** the channel configuration, the plugin policy, and whether the bridge's directories are mounted.
- It repairs the plugin's enablement and allow-list entries when it skips an install because the plugin is already current — an installed plugin still has to be enabled and named to load.

### Configure Signal

Enables the Signal channel for the account linked in Signal Messenger Bridge, and its DM policy. Requires the service to be stopped.

- **What it changes:** the channel configuration (`channels.signal`, `container` transport at the loopback proxy), the plugin policy, and whether the bridge's `public` volume is mounted.
- The Signal plugin (`@openclaw/signal`) is released with OpenClaw and pinned to the same version.
- The DM policy is Pairing, Allowlist or Open, and **Allowed Phone Numbers** is written to `allowFrom` as entered. **Open** adds `"*"`, which OpenClaw requires to accept unlisted senders; the others remove it.
- Group settings (`groupPolicy`, `groupAllowFrom`, `groups`) are not managed: values already in the config are kept, and without any OpenClaw's default is `allowlist` with nobody on it, so the agent stays out of groups.
- A `channels.signal` block written by hand prefills the form, so submitting it adopts that setup.

### Approve Browser Pairing

Admits every browser waiting at "Approve this browser" on the Web UI.

- **Requires the service to be running**, since the pending requests live in the gateway.
- **What it changes:** each pending pairing request becomes an approved operator device with a durable per-device credential. Remove one from the Web UI's device list.
- **Repeat safety:** approves whatever is pending at that moment — nothing, if nobody is waiting — so run it right after your own login attempt, not on a schedule.

### Login to StartOS

Authenticates the agent's `start-cli` against this server, using your StartOS master password.

- **This grants the agent root-equivalent control of the server.** It can then start and stop packages, read logs, change network settings, and run backups. The action's own warning says to do it only on a server designated for development, and that warning should be taken literally.
- **What it changes:** a `start-cli` session stored on the volume. It can run before the first start: it hands `/data/.startos` to the gateway's user itself.
- **It also starts the server snapshot:** the action writes `.startos/server-state.md` at once, and the daily refresh is added then if the gateway is running, otherwise at the next start.
- Everything that reaches the chat can then reach the server, which makes the gateway password and the channel DM policies load-bearing for the whole box.

### Revoke StartOS Access

Deletes the stored identity key after attempting to unenroll it from the server. A failed logout does not prevent local key removal. It also removes the server snapshot and, when the gateway is running, the daily automation if it is still as the package wrote it; otherwise the next start removes it.

The agent keeps working; it just cannot administer the server until you log in again.

### Repair OpenClaw

Runs one of OpenClaw's own maintenance commands against the stopped service and returns its output and exit code.

- **Requires the service to be stopped.** Doctor takes ownership of the state database.
- **Two commands, each with a report-only default:** `doctor --lint` reports, `doctor --fix --non-interactive` repairs config, plugin policy and state; `doctor --session-sqlite dry-run` counts importable legacy session history, `--session-sqlite import` imports it.
- **What it changes:** with a toggle on, whatever doctor decides to repair — config normalization, state-database migrations, legacy file imports. Back up first; the action's warning says so.
- The package update already runs the repairing forms for you (see [Installation and First-Run Flow](#installation-and-first-run-flow)); this action is for a gateway that still refuses to start afterwards, or for reading doctor's report.

## Tasks

Three, two of them blocking.

| Task                  | Severity   | Raised when                                                         | Cleared when                                          |
| --------------------- | ---------- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| Set Gateway Password  | `critical` | An init finds no password                                           | The action runs                                       |
| Configure AI Provider | `critical` | An init finds no selected model, or a local backend without its URL | The action saves, or an init finds a usable selection |
| Login to StartOS      | `optional` | Install                                                             | The action runs                                       |

`critical` blocks the service from starting, so a fresh install shows the two setup tasks first. Provider setup requires a selected model: a primary or a fallback, and for a package-served backend its URL in the provider entry. The package does not judge a cloud provider's credentials, which may live in OpenClaw itself; with none, the selection saves and OpenClaw reports the missing key when the model is first used. The login task is `optional` and raised once: dismissing it is a legitimate choice, and nothing raises it again.

## Health Checks

One check on the gateway, one on the bridge proxy while SimpleX or Signal is enabled, and one on shared volumes while any is granted.

| Check            | Displayed as     | Method                                                   | Grace |
| ---------------- | ---------------- | -------------------------------------------------------- | ----- |
| `primary`        | "Web Interface"  | The gateway's `/healthz` answers on its own address      | 40s   |
| `bridge-proxy`   | "Bridge Proxy"   | Every loopback route is listening                        | 10s   |
| `shared-volumes` | "Shared Volumes" | Reports the outcome of this start's shared-volume mounts | none  |

**It queries the gateway over the internal bridge** using the service's own resolved address rather than a hostname, so it survives the address changing and does not depend on name resolution between containers.

`bridge-proxy` reports that the proxy is listening, not that the bridge accepts the key: a `401` from the bridge shows up in the gateway log (the channel's reconnect loop), not here.

`shared-volumes` succeeds listing the volumes mounted under `/mnt/volumes`, or fails listing the granted volumes that could not be. It is decided once per start and does not poll. A failure there leaves the gateway and the other volumes working; check the volume under **System → Shared Volumes**.

`primary` reports that the gateway is serving. **It says nothing about the model**: a wrong API key, a rate limit, or a local backend that is running but not loaded all show a green check and an error in the chat.

## Backups and Restore

The `main` volume is copied wholesale — `sdk.Backups.ofVolumes('main')`. That is the whole agent: configuration, provider API keys, the gateway password, channel tokens, the workspace, and the accumulated memory.

**The backup contains every credential the agent holds**, in recoverable form: provider keys, the Telegram bot token, and — if StartOS access was granted — the session that administers your server. Treat it accordingly.

If StartOS access was granted it also contains the server snapshot, which is an inventory of what is installed on this box.

**The contents of shared volumes are not in it.** They are separate backup items in StartOS; select them alongside the service to protect those files. A restored shared volume is a new volume with no grants: grant it again and it reappears under `/mnt/volumes`.

A restored instance comes back configured and remembers what it knew. The `start-cli` address is rewritten to the new server on the first start, but the **session is not** — an agent restored onto a different server has to be logged in again before it can administer that one.

## Limitations and Differences

1. **Granting StartOS access gives the agent root-equivalent control of the server.** It is optional and revocable, and it is the single most consequential thing this package can do.
2. **The reverse proxy is trusted, and the origin check is not an exclusive allowlist.** The interface's addresses are listed, and OpenClaw also accepts any same-host origin on a private IP or `.local` name; another website's origin is refused. The gateway password and a one-time approval per browser are the gate.
3. **The backup holds every credential**, including the server session.
4. **The configuration is co-owned with the application**, which edits it at runtime — a change made in the chat is as real as one made through an action.
5. **With StartOS access granted, the volume holds a server inventory** (`.startos/server-state.md`), rewritten every start.
6. **Local backends must be running and healthy**, or the gateway has no model.
7. **A cloud provider sends your conversations to that provider.** Only a local backend keeps them on the box.
8. **The StartOS guidance is one file in the image**, appended to every agent's system prompt; it is switched off or replaced in `openclaw.json`, not edited. The snapshot automation is yours to reschedule, edit or remove once it exists (`openclaw cron edit`, or Automations in the Web UI); change its command and the package leaves it alone.
9. **One agent.** The package configures the default agent only.
10. **A shared volume is the agent's to change if you grant Read/write.** Nothing asks for confirmation before the agent edits or deletes a file there, and other services see the result. Grant Read where that is all it needs.

---

## Quick Reference for AI Consumers

```yaml
package_id: openclaw
image: built from ./Dockerfile # also installs a pinned start-cli binary
architectures:
  - x86_64
  - aarch64
subcontainers:
  - openclaw-sub # gateway runs as `node`; oneshots that chown run as root
volumes:
  main: /data # HOME and OPENCLAW_STATE_DIR both live here
shared_volumes: /mnt/volumes/<name> # one per volume the owner grants; never chowned, not in the backup
file_models:
  - .openclaw/openclaw.json # gateway + agent config; OpenClaw writes it too
  - .startos/auth-profiles.json # provider API keys; package-owned, not OpenClaw's agent dir
  - .startos/config.yaml # start-cli host, rewritten each start
  - simplex.json # whether SimpleX file exchange is enabled
  - signal.json # whether the Signal channel is enabled
assets:
  - bridge-proxy/bridge-proxy.mjs # loopback proxy that adds the bridge's Bearer key
startos_managed_env_vars:
  - HOME
  - OPENCLAW_STATE_DIR
  - NODE_EXTRA_CA_CERTS
  - ANTHROPIC_API_KEY # bridged from auth-profiles.json when present
  - OPENAI_API_KEY
  - GEMINI_API_KEY
  - XAI_API_KEY
  - OLLAMA_API_KEY # Ollama Cloud (`ollama-cloud/<model>`); the local Ollama backend does not use it
dependencies:
  - ollama # optional, kind: running + primary health check, only while selected
  - vllm # same
  - llama-cpp # same
  - maple-proxy # same, health check maple-proxy; provider id `maple`
  - simplex-websocket-bridge # optional, only while the channel is enabled
  - signal-messenger-bridge # optional, only while the channel is enabled
interfaces:
  ui: { type: ui, port: 18789 } # gateway password + one-time browser approval (approve-devices)
actions:
  - set-password
  - configure-api-credentials
  - connect-telegram
  - connect-whatsapp # only-running
  - configure-simplex # only-stopped
  - configure-signal # only-stopped
  - approve-devices # only-running; admits browsers waiting to pair with the Web UI
  - login-to-os # grants root-equivalent StartOS control
  - revoke-startos-access
  - repair-openclaw # only-stopped; runs `openclaw doctor`
tasks:
  - { action: set-password, severity: critical } # reactive
  - { action: configure-api-credentials, severity: critical } # install
  - { action: login-to-os, severity: optional } # install only; never re-raised
health_checks:
  - primary # checkWebUrl against the service's own bridge address; says nothing about the model
  - bridge-proxy # checkPortListening on each loopback route; only while SimpleX or Signal is enabled
  - shared-volumes # outcome of this start's shared-volume mounts; only while one is granted
```

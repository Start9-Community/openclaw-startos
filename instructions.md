# OpenClaw

OpenClaw runs an LLM of your choosing. On its own it's a chat agent with no access to your server; if you grant it access (the _Login to StartOS_ action) it gains root-equivalent control and can run any command. Install it on a server that holds no other services or keys you can't afford to lose.

## Documentation

- [Messaging channels](https://docs.openclaw.ai/channels) — connecting Telegram, WhatsApp, SimpleX, Signal, and other chat platforms to your agent.
- [Personality and identity](https://docs.openclaw.ai/pi) — shaping how your agent behaves through the workspace files (SOUL, IDENTITY, MEMORY).
- [Tools](https://docs.openclaw.ai/tools) — the toolset the agent can call.
- [Models](https://docs.openclaw.ai/models) — supported LLM providers and how model selection and fallback work.
- [Gateway](https://docs.openclaw.ai/gateway) — the control panel and WebChat that this package exposes.

## What you get on StartOS

- **The OpenClaw Gateway**, served over the **Web UI** interface — a browser-based control panel and WebChat where you talk to your agent.
- **`start-cli` bundled in the container**, so once you authenticate the package (see _Login to StartOS_ below) the agent can manage your StartOS server directly: read service status, install or remove packages, send notifications, and so on.
- **A workspace that is yours.** SOUL, IDENTITY and MEMORY live on the package's `main` volume, and the package never writes to them. Your agent is still told what it needs to know about running on StartOS (what persists, where shared folders are, how to administer the server), through OpenClaw's Agent Guidance plugin instead of through those files.
- **A server snapshot, once you grant access.** After _Login to StartOS_, the service keeps a snapshot of the server in `/data/.startos/server-state.md`: written on each start, and refreshed daily by an automation you can reschedule or remove under Automations in the Web UI. The refresh runs a command, not your AI model. Until you run that action there is no snapshot and no automation.

## Getting set up

1. Open OpenClaw's **Dashboard** tab. On a fresh install you'll see two critical tasks waiting: **Set Password** and **Configure AI Provider**. Complete them in either order — both are required before you can use the gateway.
2. Run **Set Password**. The action generates a 22-character password and shows it once, masked and copyable; save it now in your password manager — you'll need it to log in to the Web UI. (The action becomes **Reset Password** after a password is set.)
3. Run **Configure AI Provider** and pick your primary backend:
   - **Cloud** — Anthropic (Claude), OpenAI (GPT), Google (Gemini), or xAI (Grok): choose a default model (or type any id into the **Custom Model** field) and paste the provider's API key. Ollama (cloud) takes a model id from the Ollama Cloud catalog and an Ollama API key.
   - **Local** — Ollama, vLLM, or llama.cpp running on your StartOS server: enter the served model id. Selecting one adds it as a dependency (install it from the Marketplace if you haven't) and wires it automatically — no cloud key needed, and prompts stay on your server. Leave **API Key** on its default unless you have a reason to send a different key. **Context Window** is optional: for Ollama and llama.cpp leave it blank to let OpenClaw detect it (Ollama is used with at most 32,768 tokens unless you enter more), and for vLLM enter the context length the model is served with. Turn on **Reasoning** and **Image Input** if the model supports them; OpenClaw does not turn them on by itself.
   - **Maple** — Maple's hosted models, through the Maple Proxy service on your StartOS server: enter the model id, and leave **API Key** on **Maple Proxy** to use the key set in Maple Proxy's own **Configure** action (set it there first), or choose **Custom** to give OpenClaw a different Maple key. Also enter the model's context window, and turn on **Reasoning** and **Image Input** if the model supports them — Maple Proxy does not report these, so OpenClaw relies on what you enter. Selecting Maple adds Maple Proxy as a dependency.

   Optionally add a fallback model, used automatically when the primary is rate-limited or unavailable. If both models use the same provider, choose the same API Key option and enter a custom key only once. Change the model anytime from Web UI chat with the `/model` command.

4. Open the **Web UI** interface from the Dashboard and log in with the password from **Set Password**. The page then stops at **Approve this browser**: go back to the Dashboard, run **Approve Browser Pairing**, and the page connects on its own. Every new browser or device needs this once. Confirm the WebChat loads and that you can send a prompt.
5. _(Optional)_ The Dashboard also shows a **Login to StartOS** task, once. Run it only if you want the agent to administer your server: it authenticates the bundled `start-cli` with your server, which is what lets the agent act on the host, and asks for your StartOS master password. Dismiss it if you don't; it won't come back, and the action stays under Actions. **This grants the agent root-equivalent access to your server. Only do this on a machine you treat as expendable.**

## Using OpenClaw

### Web UI

The Web UI is the OpenClaw Gateway control panel and WebChat. You'll land in a chat surface backed by whichever model you configured; the gateway also exposes channel status, agent configuration, and the workspace files described in the upstream documentation.

### Channels

OpenClaw can listen on several messaging platforms in addition to the Web UI. Three are wired up as StartOS actions; the rest are configured through the upstream channels documentation.

- **Connect Telegram** — paste a bot token from [@BotFather](https://t.me/BotFather), pick a DM policy (Pairing approves new senders with a one-time code, Open accepts anyone), and restart the service for the change to take effect. After that, DM the bot to chat with your agent. To change only the DM policy later, leave the token field blank and the current token is kept.
- **Connect WhatsApp** — pick a DM policy (Allowlist with comma-separated phone numbers in international format, or Open) and run the action; it returns a QR code. Scan it from WhatsApp under **Settings → Linked Devices → Link a Device**. The service must be running to run this action.
- **Configure SimpleX** — chat with your agent over [SimpleX](https://simplex.chat), a messenger with no user identifiers. This one needs a companion service: install **SimpleX Websocket Bridge** (7.0.2:3 or later) from the Marketplace (Community Registry) first and make sure it's running, since the bridge holds the SimpleX identity your agent talks through. Then stop OpenClaw, set this action to **Enabled**, pick a DM policy (Pairing or Open), submit, and start OpenClaw again. It installs the OpenClaw SimpleX plugin for you, which can take a few minutes. Setting the action to **Disabled** removes the channel and uninstalls the plugin.

  If a later package update needs a newer version of the OpenClaw SimpleX plugin, a task reappears on the Dashboard asking you to submit **Configure SimpleX** again; that upgrade is the only thing it does.

- **Configure Signal** — chat with your agent over [Signal](https://signal.org). Install **Signal Messenger Bridge** (0.101:2 or later) from the Marketplace (Community Registry) first, make sure it's running, and link or register a Signal account with its actions; a separate number for the agent is best, since an agent on your own account ignores your own messages. Then stop OpenClaw, set this action to **Enabled**, enter that account's number, pick a DM policy (Pairing, Allowlist or Open; Allowlist takes the phone numbers allowed to message your agent), submit, and start OpenClaw again. It installs the OpenClaw Signal plugin for you, which can take a few minutes. Setting the action to **Disabled** removes the channel and uninstalls the plugin.

### Shared volumes

To let your agent work with files you keep outside OpenClaw — documents, a media library, a folder on an external drive or a network share — create a shared volume under **System → Shared Volumes** in StartOS, then give OpenClaw **Read** or **Read/write** access to it there or on OpenClaw's own **Shared Volumes** tab. OpenClaw restarts, and the agent finds the folder at `/mnt/volumes/<name>` and knows whether it may change it.

- If you run more than one agent, all of them can reach a shared volume.
- Grant **Read** unless the agent needs to change files. With **Read/write** it can edit and delete them without asking first, and any other service using the volume sees the result.
- If a drive is unplugged or a network share is offline, OpenClaw keeps running and its **Shared Volumes** health check names the volume that is missing.
- A shared volume's files are not part of OpenClaw's backup. Select the volume itself when you create a backup.

### Configuration actions

- **Reset Password** — re-runs Set Password to rotate the gateway auth token. It asks you to confirm first, since the old password stops working. The new password is shown once.
- **Configure AI Provider** — re-run any time to switch providers, change models, rotate API keys, or add/remove a fallback. The form is pre-filled with your current provider and model; API keys are never shown, so leave a key blank to keep the one already saved.
- **Approve Browser Pairing** — admits every browser currently waiting at **Approve this browser** on the Web UI. Run it right after your own login attempt; an approved browser keeps its access until you remove it under the Web UI's devices.
- **Login to StartOS** — grants the agent server administration, or re-grants it if `start-cli` ever loses its session. The Dashboard offers it once after install; after that, run it from Actions when you want it.
- **Revoke StartOS Access** — attempts to remove OpenClaw's enrollment from your server, then deletes its stored key even if the server is unreachable. OpenClaw can still chat, but it cannot administer your server. Run _Login to StartOS_ again to grant access back.
- **Repair OpenClaw** — with the service stopped, runs OpenClaw's built-in doctor and shows what it printed: check the configuration and database (and optionally apply its repairs), or import old session history into OpenClaw's database. Package updates run these repairs for you; reach for this only if the service refuses to start afterwards, and back up first when applying changes.

## Limitations

- **Privacy.** With a cloud provider (Anthropic, OpenAI, Google, xAI, Ollama Cloud), every prompt is forwarded to that provider — treat anything you type as visible to them. Maple Proxy runs on your server but forwards prompts to Maple's hosted enclaves. Choose a local backend (Ollama, vLLM, llama.cpp) to keep inference on your server.
- **Destructive capability.** Once **Login to StartOS** is complete the agent can run commands that uninstall services, change configuration, or render the server unusable. There is no built-in confirmation step; if you want a guardrail, don't run Login to StartOS. If you already granted access, run **Revoke StartOS Access** to remove the stored authentication.
- **Voice features and browser automation** advertised in the upstream docs are not available in this package — there is no companion app and no display attached to the container.
- **Channels beyond Telegram, WhatsApp, SimpleX, and Signal** (Slack, Discord, Matrix, etc.) are not wired into StartOS actions. Configure them by editing the gateway configuration following the upstream channels documentation.

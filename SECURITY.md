# Security Policy

This policy covers the OpenClaw StartOS package: the code in this repository (the StartOS service
under `startos/`, the loopback bridge proxy under `assets/bridge-proxy/`, and the skill and
workspace files the image ships), and how it configures and runs OpenClaw. OpenClaw itself is
installed unmodified from its official release. A vulnerability in OpenClaw, including its official
channel plugins such as Signal, belongs with the OpenClaw project; follow
[its security policy](https://github.com/openclaw/openclaw/security/policy). A vulnerability in the
SimpleX channel plugin, in the SimpleX Websocket Bridge or Signal Messenger Bridge services, or in
StartOS belongs with that project.

## Reporting a vulnerability

Report privately, never in a public issue, pull request or discussion. Any of these reaches the
maintainer:

- GitHub: private vulnerability reporting on the maintainer's own repository,
  <https://github.com/lundog/openclaw-startos/security/advisories/new>
- Email: security@lundog.com
  - OpenPGP: `89BF F0EA 0FBC CC24 DBF6 1562 E893 5512 E68D AA5A`, from
    <https://mail-api.proton.me/pks/lookup?op=get&search=security@lundog.com>
- Nostr: a direct message to `npub1lund0g20kk4jdvhe3eljfpj85tz3r4ksgxssap685reuxv3dt4gsfh76mv`.
  A private direct message (NIP-17) is preferred; an older NIP-04 message is read too.

Do not use the advisory form of the Start9-Community repository: a report filed there does not
reach the maintainer.

Include:

- The package version exactly as StartOS shows it, such as `2026.12.4:0`.
- What an attacker gains, and what access they need to start: a place on the LAN, the Web UI
  without the gateway password, a signed-in browser that has been approved, a SimpleX or Signal
  contact that can message the agent, or another service on the same StartOS server. Granting the
  agent StartOS access with the Login to StartOS action deliberately lets it administer the server,
  so a report about that access needs to show more than what the action grants.
- Steps to reproduce, ideally from a fresh install.
- Whether you want credit in the release notes, and the name to use.

## What to expect

- An acknowledgment within 72 hours.
- A fix released as a new version of the package, named in its release notes. Fixes are made to
  the latest released version only.
- Time to fix before anything is published: please do not disclose a report until the fix has been
  released.

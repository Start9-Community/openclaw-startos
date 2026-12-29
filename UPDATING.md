# Updating the upstream version

OpenClaw is installed into the image at build time by the official `openclaw.bot` installer, with the version pinned by the `OPENCLAW_VERSION` build ARG in `Dockerfile`. There is no `dockerTag` in the manifest. The image also bundles the GitHub CLI (`gh`, pinned by `GH_VERSION`) into the in-container workspace, where the OpenClaw agent relies on it.

**Treat `gh` as part of the OpenClaw update, not a separate pin.** Whenever you update OpenClaw, check `gh` in the same pass and bump it too if a newer stable release exists. The two ARGs move together.

## Determining the upstream version

- **OpenClaw** — canonical home: [openclaw/openclaw](https://github.com/openclaw/openclaw) (the `upstreamRepo`). Ask npm, not GitHub: the installer resolves the version through npm, and upstream maintains several release lines at once (`extended-stable` on the older series, `beta` on the next one), so the newest GitHub tag by date is routinely _not_ the one to pin.

  ```
  curl -s https://registry.npmjs.org/openclaw | jq -r '."dist-tags".latest'
  ```

  Pin that value verbatim in `Dockerfile` as `OPENCLAW_VERSION`. Never pin a `beta`/`alpha` dist-tag.

  Two more pins move with it. Upstream drops Node lines between releases, so check the floor against the base image (`FROM node:<version>-bookworm-slim@<digest>` in `Dockerfile`). That base is pinned by tag and digest: on each bump, and whenever Node.js publishes a security release, move it to the newest release of its line, tag and digest together (`docker buildx imagetools inspect node:<version>-bookworm-slim`):

  ```
  npm view openclaw@<version> engines.node
  ```

  And raise `SIMPLEX_PLUGIN.minVersion` in `startos/actions/configureSimplex.ts` to a SimpleX plugin release that actually loads on the new OpenClaw. **The plugin's peer range is not evidence of that:** 2.0.0 and 2.1.0 both declare `>=2026.9.3-0` yet fail on 2026.10.1, which removed the `plugin-sdk/infra-runtime` subpath they import. Check the release's SDK imports against the new core's exports instead — this prints nothing when every import resolves:

  ```bash
  plugin=2.3.0 core=2026.12.23 d=$(mktemp -d)
  curl -sL "https://registry.npmjs.org/@dangoldbj/openclaw-simplex/-/openclaw-simplex-$plugin.tgz" | tar -xz -C "$d"
  curl -s "https://registry.npmjs.org/openclaw/$core" | jq -r '.exports | keys[]' > "$d/exports"
  grep -rhoE 'openclaw/plugin-sdk[a-zA-Z0-9/_-]*' "$d/package/dist" | sort -u | sed 's#^openclaw#.#' | grep -vxFf "$d/exports"
  ```

  Set `SIGNAL_PLUGIN.minVersion` in `startos/actions/configureSignal.ts` to the new `OPENCLAW_VERSION`: `@openclaw/signal` is released with OpenClaw and requires that release (`npm view @openclaw/signal@<version> peerDependencies.openclaw`).

  The package-update migration checks these pins after doctor finishes its state repairs and reruns doctor after any install attempt. Hold the OpenClaw bump if no compatible plugin release exists: doctor can exit successfully without loading the channel plugin.

  > [!WARNING]
  > **A `-N` suffix is a post-release correction upstream, but a _pre_-release to ExVer — never let it into the package version.**
  > Upstream ships fixes to an already-released version as `X.Y.Z-1`, `X.Y.Z-2`, … and moves the npm `latest` dist-tag onto them. ExVer reads that suffix as a prerelease and orders it _below_ plain `X.Y.Z`, so a package version of `2026.7.1-2:0` sorts under the published `2026.7.1:6` and StartOS would never offer it as an update.
  >
  > So the two version strings deliberately diverge: `OPENCLAW_VERSION` carries the full correction tag, while `startos/versions/current.ts` stays on the base upstream version and takes a downstream bump (`2026.7.1:6` → `2026.7.1:7`). Only a new _base_ version (`2026.8.1`) resets the downstream revision to `:0`.

- **GitHub CLI (`gh`)** — canonical home: [cli/cli](https://github.com/cli/cli).
  ```
  gh release view -R cli/cli --json tagName -q .tagName
  ```
  Strip the leading `v` for the pin. Pin lives in `Dockerfile` as `GH_VERSION`.

## Applying the bump

- **OpenClaw** — edit `Dockerfile` and update the `OPENCLAW_VERSION` ARG default to the npm `latest` value (no `v` prefix), keeping any `-N` correction suffix. Then set `startos/versions/current.ts` per the warning above — base version only, downstream bumped. If the new OpenClaw gates startup on a state migration of its own (`gateway.maintenance_required`, exit 78), run it from `migrations.up`; the packaging guide's versions page says when that earns `current.ts` its own file.
- **`migrations.down`** — allow it only when the previous OpenClaw opens the new release's databases. Compare `PRAGMA user_version` of `state/openclaw.sqlite` and of an agent's `openclaw-agent.sqlite` before and after the new doctor. An unchanged schema qualifies. So does a migration OpenClaw marks as readable by the older build (its `minReader` floor), once the older gateway has been started on the migrated data; otherwise the older build refuses the database and `down` is `IMPOSSIBLE`. A plain update's `up` is `migrateWithDoctor(effects)` and its `down` is `prepareOpenClawDowngrade(effects, '<previous OpenClaw>')`, both in `startos/doctorMigration.ts`; the second puts back the Signal plugin build and `meta.lastTouchedVersion`. When the update raises `SIMPLEX_PLUGIN.minVersion` to a release that requires the new OpenClaw, pass the previous SimpleX plugin version as its third argument: the previous OpenClaw skips a plugin built for a newer one, which leaves the channel without a plugin. A version file adds only what is specific to its release.
- **GitHub CLI** — edit `Dockerfile` and update the `GH_VERSION` ARG default to the new version (no `v` prefix).

After editing, confirm with `grep -rn '<OLD_VERSION>' --include='*.ts' --include=Dockerfile` that no stale references remain.

## The baked `start-cli` (`START_CLI_VERSION`)

Separate from OpenClaw and `gh`, the `Dockerfile` downloads a `start-cli` binary for the **Login to StartOS** action, pinned by `START_CLI_VERSION` in `startos/utils.ts` and passed through the manifest's `buildArgs`. It tracks the `start-cli` release line in the [`Start9Labs/start-technologies`](https://github.com/Start9Labs/start-technologies) monorepo — not OpenClaw, and not StartOS itself. It moves on its own schedule, so check it whenever you touch this file.

> [!WARNING]
> **Do not use a bare `gh release view` on that repo.** The monorepo publishes releases for several products under per-product tag prefixes (`start-cli/`, `start-sdk/`, `start-wrt/`, …), so "Latest" may refer to a different product.

Find the latest `start-cli` tag specifically:

```bash
gh release list -R Start9Labs/start-technologies -L 60 --json tagName \
  -q '[.[] | select(.tagName | startswith("start-cli/"))][0].tagName'
```

Set `START_CLI_VERSION` to the version without the `start-cli/v` prefix. The `Dockerfile` builds the product-scoped tag back as `start-cli%2Fv${START_CLI_VERSION}` — the `%2F` is load-bearing, since the tag contains a slash.

The release must publish both Linux architectures this package builds. Verify before pinning:

```bash
gh release view "start-cli/v<version>" -R Start9Labs/start-technologies \
  --json assets -q '.assets[].name' \
  | grep -E '^start-cli_(x86_64|aarch64)-linux$'
```

Finally, check whether the new CLI needs a newer StartOS than the package's manifest `osVersion` — **the two floors are independent**, so re-derive the CLI's floor on every CLI bump rather than assuming the package's covers it.

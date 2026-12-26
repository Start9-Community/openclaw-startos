# Pinned to a patched Node.js release by tag and digest; move both together.
FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214

RUN [ "$(node --version)" = "v26.15.1" ]

ARG START_CLI_VERSION
ARG GH_VERSION=2.108.0
ARG OPENCLAW_VERSION=2026.12.21

# Install dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    jq \
    python3 \
    ripgrep \
    tmux \
    wget \
    && rm -rf /var/lib/apt/lists/*

# Install GitHub CLI (direct binary)
RUN ARCH="$(dpkg --print-architecture)" && \
    curl -fsSL "https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_linux_${ARCH}.tar.gz" \
    | tar -xz --strip-components=1 -C /usr/local

# Install uv (Python package manager)
RUN curl -LsSf https://astral.sh/uv/install.sh | UV_INSTALL_DIR=/usr/local/bin sh

# Install openclaw using the official install script (non-interactive)
ENV HOME=/opt/openclaw-home
RUN mkdir -p /opt/openclaw-home && \
    curl -fsSL https://openclaw.bot/install.sh | bash -s -- --no-prompt --no-onboard --version "${OPENCLAW_VERSION}"

# Install start-cli from its product-scoped release in the start-technologies
# monorepo (see UPDATING.md). Authenticated at runtime by "Login to StartOS".
RUN curl -fsSL "https://github.com/Start9Labs/start-technologies/releases/download/start-cli%2Fv${START_CLI_VERSION}/start-cli_$(uname -m)-linux" -o /usr/local/bin/start-cli \
    && chmod +x /usr/local/bin/start-cli

# Stage skill files (loaded via extraDirs in openclaw.json)
COPY skills/start-cli/SKILL.md /opt/skills/start-cli/SKILL.md

# What the agent is told about running on StartOS (the Agent Guidance plugin
# reads it; see startos/guidance.ts). Root-owned, so the agent cannot edit it.
COPY guidance/STARTOS.md /opt/startos/guidance/STARTOS.md

# Writes the server snapshot (see startos/serverState.ts). The package runs it
# at start and the daily automation runs it as a command. Root-owned too.
COPY bin/server-state.mjs bin/server-state-contract.ts /opt/startos/bin/

# Set runtime environment variables
ENV NODE_ENV=production
ENV HOME=/data
ENV OPENCLAW_STATE_DIR=/data/.openclaw
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
# Include openclaw binary paths - both npm global and where openclaw may install its native binary
ENV PATH="/opt/openclaw-home/.openclaw/bin:/usr/local/lib/node_modules/openclaw/bin:/usr/local/bin:$PATH"

WORKDIR /data

# The entrypoint will be provided by the StartOS daemon configuration
# Default command runs the gateway
CMD ["openclaw", "gateway", "--port", "18789", "--bind", "lan"]

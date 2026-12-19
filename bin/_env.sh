#!/usr/bin/env bash
# Shared setup for the bin/ scripts. Sourced, never run directly.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ROOT

# Deployment-specific settings (host paths, a job queue, the service unit) can live in an
# untracked .ops/ directory next to the code. Everything here works without it.
if [[ -f "$ROOT/.ops/env.sh" ]]; then
  # shellcheck source=/dev/null
  source "$ROOT/.ops/env.sh"
fi

command -v node >/dev/null 2>&1 || { echo "torque: node not found on PATH (see .nvmrc)" >&2; exit 1; }
want="$(cut -d. -f1 "$ROOT/.nvmrc")"
have="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "$have" != "$want" ]]; then
  echo "torque: node $have found, .nvmrc asks for $want (nvm use)" >&2
fi
export PATH="$ROOT/node_modules/.bin:$PATH"

ensure_deps() {
  if [[ ! -d "$ROOT/node_modules/vite" ]]; then
    echo "==> installing dependencies"
    (cd "$ROOT" && env -u NODE_ENV npm install --include=dev --no-audit --no-fund)
  fi
}

# Heavy jobs (build, test) can be routed through a queue by defining ops_job in .ops/env.sh.
# ops_job <kind> <command...> must exec the command; without one the job just runs here.
queue() {
  if declare -F ops_job >/dev/null && [[ "${TORQUE_IN_QUEUE:-0}" != "1" ]]; then
    ops_job "$1" env TORQUE_IN_QUEUE=1 "${@:2}"
  fi
}

# The API key for live runs: from the environment, .env (read by the server itself),
# or a secrets hook (ops_secrets) in .ops/env.sh.
load_secrets() {
  if declare -F ops_secrets >/dev/null; then ops_secrets; fi
}

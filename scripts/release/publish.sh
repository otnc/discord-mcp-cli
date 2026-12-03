#!/usr/bin/env bash
set -euo pipefail

# Only the executables are published; core is private and bundled into each dist.
# mcp goes first, because cli depends on the same version of it for `serve`.
for dir in packages/mcp packages/cli; do
  path=$(node -p "const p = require('./$dir/package.json'); encodeURIComponent(p.name) + '/' + p.version")
  status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' --max-time 30 "https://registry.npmjs.org/$path")
  case "$status" in
    200) echo "$path is already published." ;;
    404)
      cp LICENSE-MIT LICENSE-APACHE "$dir/"
      pnpm publish "$dir" --access public --provenance --no-git-checks --ignore-scripts --tag "$DIST_TAG"
      ;;
    *) printf 'npm registry lookup for %s failed (HTTP %s).\n' "$path" "$status" >&2; exit 1 ;;
  esac
done

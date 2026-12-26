#!/bin/sh
# Bump every website entry, lazy import and service worker allowlist in one pass.
set -eu
cd "$(dirname "$0")"
exec node scripts/version-assets.mjs "$@"

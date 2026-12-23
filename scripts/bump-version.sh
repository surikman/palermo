#!/usr/bin/env bash
# Raises the number in VERSION and writes it everywhere it is used:
#   index.html  - ?v=N on CSS/JS and data-version (shown on the home screen)
#   sw.js       - VERSION (cache name and ?v=N of the cached files)
# Usage: scripts/bump-version.sh        (raise by 1)
#        scripts/bump-version.sh --sync (only write the current version)
set -euo pipefail
cd "$(dirname "$0")/.."
v=$(tr -d '[:space:]' < VERSION)
if [ "${1:-}" != "--sync" ]; then v=$((v + 1)); echo "$v" > VERSION; fi
perl -pi -e 's/\?v=\d+"/?v='"$v"'"/g; s/data-version="\d+"/data-version="'"$v"'"/' index.html
perl -pi -e 's/^var VERSION = "\d+";/var VERSION = "'"$v"'";/' sw.js
echo "version $v"

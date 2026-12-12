#!/usr/bin/env bash
# Loads a course folder into the deployed app: bundle -> load -> embed -> generate bank + mock variants.
# Usage: BASE=https://study-agent-green.vercel.app ADMIN_TOKEN=... scripts/ingest/run.sh <course dir> [questions per topic]
set -euo pipefail
DIR=$1; N=${2:-8}
H=(-H "content-type: application/json" -H "x-admin-token: $ADMIN_TOKEN")
node "$(dirname "$0")/bundle.mjs" "$DIR" > /tmp/bundle.json
LOAD=$(curl -sS --fail-with-body "${H[@]}" --data-binary @/tmp/bundle.json "$BASE/api/admin/load"); echo "$LOAD"
CID=$(node -e 'console.log(JSON.parse(process.argv[1]).courseId)' "$LOAD")
while :; do
  R=$(curl -sS --fail-with-body "${H[@]}" -d "{\"courseId\":\"$CID\"}" "$BASE/api/admin/embed"); echo "$R"
  [[ $(node -e 'console.log(JSON.parse(process.argv[1]).remaining)' "$R") == 0 ]] && break
done
echo "course id: $CID (generate questions with scripts/ingest/generate.sh)"

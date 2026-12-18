#!/usr/bin/env bash
# Append one synthetic test email for this workflow run (used by deploy cleanup).
set -euo pipefail

EMAIL="${1:?usage: ci-record-synthetic-email.sh <email>}"
FILE="${CI_SYNTHETIC_EMAILS_FILE:-${GITHUB_WORKSPACE:-.}/.ci-synthetic-emails.txt}"
mkdir -p "$(dirname "$FILE")"
printf '%s\n' "$(printf '%s' "$EMAIL" | tr '[:upper:]' '[:lower:]')" >>"$FILE"
echo "Recorded synthetic email for cleanup ($FILE)."
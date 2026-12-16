#!/usr/bin/env bash
# Owner script: prove Telegram token → API → (provisioner) round trip metadata.
# Usage:
#   JUSTUP_API=https://apim-justup-prod.azure-api.net/api \
#   JUSTUP_COOKIE='justup_session=…' \
#   JUSTUP_ASSISTANT_ID='uuid' \
#   TELEGRAM_BOT_TOKEN='123:ABC' \
#   ./scripts/telegram-roundtrip.sh
set -euo pipefail

API_BASE="${JUSTUP_API:-http://localhost:8080/api}"
ASSISTANT="${JUSTUP_ASSISTANT_ID:?set JUSTUP_ASSISTANT_ID}"
TOKEN="${TELEGRAM_BOT_TOKEN:?set TELEGRAM_BOT_TOKEN from BotFather}"
COOKIE="${JUSTUP_COOKIE:-}"

hdr=(-H "Content-Type: application/json")
if [[ -n "$COOKIE" ]]; then
  hdr+=(-H "Cookie: $COOKIE")
fi

echo "→ Telegram getMe (direct)"
ME=$(curl -fsS "https://api.telegram.org/bot${TOKEN}/getMe")
echo "$ME" | head -c 200
echo

echo "→ JustUp validate"
curl -fsS "${hdr[@]}" -X POST \
  "${API_BASE}/v1/assistants/${ASSISTANT}/channels/telegram/validate" \
  -d "$(jq -n --arg t "$TOKEN" '{botToken:$t}')"
echo

echo "→ JustUp link (encrypted storage)"
curl -fsS "${hdr[@]}" -X PUT \
  "${API_BASE}/v1/assistants/${ASSISTANT}/channels/telegram" \
  -d "$(jq -n --arg t "$TOKEN" '{botToken:$t}')"
echo

echo "→ Poll channel status (up to 3 min)"
for i in $(seq 1 18); do
  STATUS=$(curl -fsS "${hdr[@]}" "${API_BASE}/v1/assistants/${ASSISTANT}/channels/telegram")
  echo "  [$i] $STATUS"
  if echo "$STATUS" | jq -e '.syncState == "synced"' >/dev/null 2>&1; then
    echo "✓ syncState synced — open Telegram and message your bot."
    exit 0
  fi
  sleep 10
done

echo "⚠ sync still pending; check provisioner logs and tenant pod." >&2
exit 1
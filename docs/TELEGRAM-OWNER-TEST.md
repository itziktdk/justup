# Owner test: real Telegram bot

1. Create a bot via [@BotFather](https://t.me/BotFather) (`/newbot`).
2. In JustUp: **ערוצים** → paste the bot token (not the demo token).
3. Confirm the UI shows linked status (token stored encrypted server-side).
4. Open your bot in Telegram and send a Hebrew message; expect a reply once the tenant is `ready` and OpenClaw Telegram channel is wired (next provisioner iteration may require tenant pod restart after token save).

CI uses the demo token path only (`DEMO` in token) to avoid secrets in GitHub.
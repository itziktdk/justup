# בדיקת בעלים: בוט Telegram אמיתי

מסמך קצר לבדיקה ידנית אחרי מיזוג S4 — בלי לשמור סודות ב־Git.

## לפני שמתחילים

1. ב־Telegram, אצל [@BotFather](https://t.me/BotFather), ליצור בוט חדש (`/newbot`) ולשמור את **הטוקן** במקום בטוח.
2. להיכנס ל־JustUp בפרודקשן (או לסביבה שבה ה־API והפרוביז׳נר רצים).
3. לוודא שהעוזר במצב `ready` (מסך השיחה עובד).

## חיבור בממשק

1. לפתוח **ערוצים**.
2. להדביק את טוקן הבוט וללחוץ **בודקים מול Telegram** — אמור להופיע `@username` של הבוט.
3. **שומרים ומחברים** — הטוקן נשמר מוצפן (Key Vault כשמוגדר, אחרת AES עם סוד הסשן).
4. בסטטוס מצד ימין: קודם «מסנכרן לענן…», ואחרי שהפרוביז׳נר מסיים — «מחובר בענן».

## בדיקה מהירה בסקריפט (מומלץ)

מהמחשב שלכם, עם עוגיית סשן פעילה מהדפדפן:

```bash
export JUSTUP_API="https://apim-justup-prod.azure-api.net/api"
export JUSTUP_COOKIE='justup_session=…'   # מ־DevTools → Application → Cookies
export JUSTUP_ASSISTANT_ID='…'             # מזהה העוזר מה־API או מהמסך
export TELEGRAM_BOT_TOKEN='…'              # מ־BotFather בלבד — לא ב־Git

chmod +x scripts/telegram-roundtrip.sh
./scripts/telegram-roundtrip.sh
```

הסקריפט:

- קורא ל־`getMe` ישירות מול Telegram;
- מאמת ושומר דרך ה־API;
- ממתין ל־`syncState: synced`.

## שיחה אמיתית

1. לפתוח את הבוט ב־Telegram ולשלוח הודעה בעברית.
2. בפעם הראשונה ב־DM, OpenClaw עשוי לדרוש **pairing** — לאשר את השולח (לפי מדיניות `dmPolicy: pairing` בקונפיג).
3. אם אין תשובה: לבדוק לוגים של פרוביז׳נר, pod של ה־tenant, ו־egress ל־`api.telegram.org:443`.

## CI לעומת פרודקשן

ב־CI משתמשים בטוקן לדוגמה (`DEMO` בשם) כדי שלא יישמרו סודות ב־GitHub. רק הבעלים מריץ טוקן אמיתי.

## אחרי מיזוג (לסוכן הבעלים)

- לוודא ש־`KEY_VAULT_NAME` מוגדר ל־API ולפרוביז׳נר, וש־`justup-api-secrets` / `session-hmac-secret` קיימים ב־AKS לפרוביז׳נר (לפענוח מקומי אם אין KV).
- לפרוס מחדש image של הפרוביז׳נר אחרי המיזוג.
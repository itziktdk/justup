# JustUp G1: תוצאות ראשונות (14.12.2026, בלילה)

## מה הוקם (כל המשאבים בתוך rg-justup-g1, מנוי MCAP)
- **RG** `rg-justup-g1` ב-swedencentral, עם התגים project=justup, phase=g1, expires=2026-12-28.
- **תקציב** `budget-justup-g1`: ‏$160 על ה-RG, עם התראות ב-50%, 80% ו-100%, ותחזית ל-100%. ההתראות נשלחות ל-Owner.
- **תקציב נוסף** `budget-justup-g1-nodes`: ‏$120 על ה-RG שבו AKS שם את הצמתים (`MC_rg-justup-g1_aks-justup-g1_westeurope`). צריך אותו כי עלויות ה-VM, ה-LB והדיסקים נרשמות שם ולא נספרות בתקציב הראשון.
- **AKS** `aks-justup-g1` ב-**westeurope**: ‏Free tier, ‏Kubernetes 1.36, ‏Azure Linux 3, ‏Calico, ‏OIDC ו-Workload Identity.
  - **למה westeurope:** ב-swedencentral קיבלנו `AKSCapacityHeavyUsage` פעמיים, וב-westeurope הגודל D2as_v5 חסום במנוי. לכן הצומת הוא **Standard_D2as_v6** (‏2 vCPU, ‏8GiB, ‏$0.11 לשעה).
- **Pool** `kata`: צומת אחד עם `KataVmIsolation`. יש בו את ה-runtime classes ‏`kata-vm-isolation` (overhead של 600Mi) ו-`kata-vm-isolation-v2` (overhead של 32Mi).
- **Azure OpenAI** `aoai-justup-g1` ב-swedencentral, עם deployment של `gpt-4.1-mini` (GlobalStandard, ‏20K TPM).
  - **Local auth כבוי במנוי:** `disableLocalAuth=true` הוא policy של MCAP, ולא הדלקתי אותו. לכן **אין מפתחות בכלל**.
- **Identity** `id-justup-model-proxy` עם הרשאת Cognitive Services OpenAI User על ה-AOAI, ו-federated credential ל-`justup-cp/model-proxy`. גם המשתמש שלך קיבל את אותה הרשאה, לבדיקות מהתיבה.
- **Namespace** `justup-cp`: ‏**model-proxy**, אב-טיפוס של שער המודלים.
  - מקבל בקשות בפורמט OpenAI, ומשיג טוקן Entra דרך Workload Identity.
  - סופר טוקנים לכל tenant, עם תקרה יומית של 300K טוקנים (החזרת 429).
  - ל-tenants אין שום credential.
- **Tenants** `t-a1` ו-`t-a2`, כל אחד:
  - OpenClaw ‏2026.12.10 (‏`ghcr.io/openclaw/openclaw:2026.12.10`) ב-Kata v1.
  - PVC של 4GiB, ‏NetworkPolicy שחוסם הכול כברירת מחדל, ויציאה מותרת רק ל-DNS, ‏HTTPS ציבורי ו-model-proxy.
  - בלי טוקן של service account, כ-non-root, ועם root filesystem לקריאה בלבד.
- **‏t-a3:** ניסיון עם v2 (‏replicas=0, ראו בהמשך).
- **Pool זמני** `dense16` (E2as_v6, ‏16GiB): הוקם לבדיקת צפיפות ונמחק אחריה.

## מדידות
| מדד | תוצאה |
|---|---|
| הפעלה קרה, כשה-image (701MB) לא בצומת | 92 שניות עד ready. משיכת ה-image לקחה 32 שניות |
| הפעלה קרה, כשה-image בצומת (tenant שני) | 50 שניות |
| **השכמה מ-0 ל-1** (3 ריצות, image בצומת, PVC על Azure Disk) | ה-container רץ אחרי 8.4–10.5 שניות, וה-gateway מוכן אחרי **45.1–46.5 שניות**. האתחול של OpenClaw ב-vCPU אחד הוא רוב הזמן |
| RAM בתוך ה-VM של ה-pod, במנוחה (‏limit של 1.5GiB) | 986–1156MiB בשימוש. ה-RSS של ה-gateway הוא כ-780MiB |
| RAM בזמן שיחה (תור אחד עם gpt-4.1-mini, כולל תהליך ה-CLI) | שיא של 1440MiB מתוך 1478. **קרוב מדי לגבול** |
| זמן תור | המודל לקח 4.1 שניות (7,219 טוקנים נכנסים ו-38 יוצאים). דרך ה-CLI בתוך ה-pod, 30 שניות |
| 1, 3 ו-5 agents ב-tenant אחד | במנוחה: 1001, ‏1091 ו-1171MiB. אחרי תור לכל agent: 1264, ‏1325 ו-1364MiB. **כ-42MiB לכל agent נוסף** |
| ‏Tenants לצומת, v1, ‏D2as_v6 (8GiB, ‏5.3GiB allocatable) | 3 tenants (request של 1Gi ו-600Mi overhead), והצומת מגיע ל-97% מה-requests |
| ‏Tenants לצומת, v1, ‏E2as_v6 (16GiB, ‏11.2GiB allocatable) | **5 tenants** (request של 1.5Gi ו-600Mi). ה-6 נשאר Pending. בשימוש בפועל: 7.6GiB (66%) |
| ‏v2 | ה-pool `kata` קיבל את התווית של v2, אבל pool חדש (`dense16`) לא קיבל אותה, אז pods של v2 נשארו Pending. ב-`t-a3` ‏(v2 עם Azure Disk PVC), ה-gateway נכשל עם "Missing config", כי הקובץ שה-init container כתב לא נשמר ב-PVC |

## בדיקות בידוד (מ-tenant a1)
| בדיקה | תוצאה |
|---|---|
| Kernel | בצומת `6.18.58.mshv2-3.azl3`, וב-pod ‏`6.18.58.mshv1-2.azl3`. ה-kernel נפרד, כלומר יש VM לכל pod ✅ |
| IMDS ‏169.254.169.254 | חסום ✅ |
| WireServer ‏168.63.129.16 | חסום ✅ |
| ה-pod וה-Service של tenant a2 | חסומים ✅ |
| kubelet בצומת ‏(10250) | חסום ✅ |
| טוקן של service account | לא קיים ✅ |
| תהליכים | רואים 4, כולם של ה-pod עצמו ✅ |
| PVC של אחרים ב-/proc/mounts | 0 ✅ |
| uid | 1000 (non-root) ✅ |
| API server ‏(443) | **נגיש ברשת** (מחזיר 401 בלי טוקן). אין הרשאה, אבל צריך לחסום אותו ב-NetworkPolicy לפי ה-IP של ה-API server ⚠️ |
| עומס משאבים (OOM) | עוד לא נבדק |

## עלות עד עכשיו (משוערת)
- **השקעה ל-14 יום:** ‏D2as_v6 ‏24/7 ‏$36.96, דיסק מערכת $2.67, ‏LB ‏$8.40, ‏IP ‏$1.68, ‏PVC כ-$1, ‏dense16 כ-$0.10, ומודלים פחות מ-$1 עד עכשיו.
- **סה"כ:** כ-**$51 (כ-₪170)**, ועם 30% לבלת"ם כ-$66 (כ-₪220). התקציב הוא $160.

## מה הלאה
1. להגדיל את ה-limit ל-2Gi, בגלל השיא בשיחה.
2. לחסום את ה-API server ב-NetworkPolicy.
3. בדיקת OOM ו-noisy neighbor.
4. לבדוק v2: ‏pool חדש שיקבל את התווית, ואחסון בלי PVC.
5. אב-טיפוס של השכמה דרך HTTP ו-webhook של Telegram, ולמדוד את התשובה הראשונה אחרי השכמה.
6. להאיץ את האתחול של OpenClaw: יותר CPU בזמן האתחול (limit של 2), ‏slim image, או מאגר חם.
7. אחסון מקומי עם גיבוי ל-Blob, במקום Azure Disk.

## עדכון 01:40 (שעון ישראל)
- **זיכרון:** ה-limit של a1 ו-a2 הוגדל ל-2Gi. ה-VM של ה-pod מראה 1982MiB, מתוכם 1360MiB בשימוש במנוחה, ותור עם המודל עדיין עובד.
- **חסימת ה-API server:** ניסיתי להוסיף את ה-IP הציבורי של ה-API server לרשימת ה-except ב-NetworkPolicy. **זה לא עזר.** ה-API עדיין נגיש מה-pod ומחזיר 401, כנראה כי התעבורה עוברת דרך ‏kubernetes.default ‏(ClusterIP) או דרך konnectivity.
  - **אפשרויות לתיקון:** ‏API Server VNet Integration ו-authorized IP ranges, או Calico GlobalNetworkPolicy לפני DNAT.
  - **בינתיים:** אין טוקן ב-pod, וגישה אנונימית מחזירה 401.


## שלב 2 — 14.12.2026, 01:35–02:15 (שעון ישראל)

### 1. זמן התעוררות (יעד: עד 20 שניות כפי שהמשתמש מרגיש)
מדידה של pod חדש מאפס ועד Ready, על D2as_v6 (‏2 vCPU, ‏8GiB), כשה-image כבר נמצא בצומת. הנתונים הגולמיים ב-`results/wake-variants.txt`.

| גרסה | Ready (שניות) | HTTP מאזין | RSS |
|---|---|---|---|
| v1, ‏CPU limit 1, כל 17 ה-plugins (בסיס) | 50.5 | 13.6s | 801MB |
| v1, ‏CPU limit 2 (boost) | 47.5 | 15.7s | 813MB |
| v1, ‏limit 1, רק 3 plugins (‏`plugins.allow`) | 42.8 | 13.2s | 810MB |
| v1, ‏limit 2 ועם 3 plugins | 47.6 | 12.4s | 778MB |
| **v2, ‏limit 2 ועם 3 plugins** | **27.0** | **4.8s** | 823MB |
| **pool חם: claim של pod קיים** | **כ-0.4 שניות** ל-hot reload של הקונפיג | — | — |

- **פרופיל ההפעלה (v1):** ‏`process.bootstrap` לבדו לוקח כ-26 שניות, ‏`config-ready` כ-13 שניות (רובו עבודת CPU), ואחרי שה-HTTP מאזין יש עוד כ-30 שניות של sidecars ו-post-attach עד `/startupz` מוכן. ה-image ‏(`2026.12.10` ו-`-slim`) שוקל 701MB בשני המקרים, כך שאין image רזה יותר להחליף אליו.
- **CPU boost:** לא עוזר. בצומת עם 2 vCPU, הגדלת ה-limit ל-2 לא קיצרה את הזמן.
- **פחות plugins:** חוסך מעט (כ-5 שניות ב-v1). ב-v2 ההפעלה מהירה הרבה יותר (27 שניות).
- **pool חם:** ‏OpenClaw מזהה שינוי ב-`openclaw.json` ומחיל hot reload (שם ה-agent ו-header של ה-tenant) תוך כ-0.4 שניות, בלי restart. תור ראשון אחרי ה-claim לקח 6–9 שניות (כולל קריאה ל-gpt-4.1-mini).
- **snapshot/restore:** שחזור מגיבוי מוצפן לוקח כ-29 שניות (ראו סעיף 3), כלומר לא מהיר יותר מהפעלה רגילה.
- **ההמלצה:** pool קטן של pods גנריים חמים לכל צומת. ‏claim הוא כתיבת קונפיג וסודות ושחזור ה-state, ואחריו hot reload. השילוב הוא v2 ועם `plugins.allow` מינימלי. זמן ההתעוררות המורגש: כ-2 שניות עד שה-pod מוכן, ועוד זמן התור הראשון. בלי pool חם, הזמן ב-v2 הוא כ-27 שניות, שזה מעל היעד.
- **מגבלה:** ב-claim עם state קיים (משתמש חוזר), צריך לשחזר את ה-state לפני ה-reload, ולא בדקנו hot swap מלא של ה-state בתוך pod רץ. זו שאלה פתוחה.

### 2. Kata v2 (preview): עובד
- **שורש הבעיה:** ב-`kata-vm-isolation-v2`, ‏emptyDir הוא **tmpfs נפרד לכל container**. מה שה-init container כותב לא מגיע ל-container הראשי (בדיקה עם busybox: הקובץ קיים ב-init וחסר ב-main). ‏ConfigMap כן נטען כרגיל.
- **התיקון:** בלי init container. ה-container הראשי מעתיק את הקונפיג מה-ConfigMap ומריץ `exec node ... gateway run` (בקובץ `gen-v2.sh`). אחרי התיקון ה-pod עלה תוך 27 שניות, והתורים עם המודל עובדים.
- **Overhead:** לפי ה-RuntimeClass, ‏v1 מוסיף 600Mi לכל pod ו-v2 מוסיף 32Mi. ה-VM הפנימי ב-v2 רואה 2 vCPU ו-1982MB, ומתוכם בשימוש כ-1.2GB (כולל ה-tmpfs).
- **צפיפות (חישוב, לא מדידה, כי לא נשאר זמן):** ‏allocatable בצומת של 8GiB הוא 5.45GiB, ורכיבי המערכת וה-control plane לוקחים כ-1GiB. עם request של 1Gi: ‏v1 = ‏1.6Gi לכל tenant, כלומר **2 tenants**, ו-v2 = ‏1.03Gi, כלומר **4 tenants**. בצומת של 16GiB נמדדו בשלב 1 חמישה tenants ב-v1, ולפי החישוב ייכנסו כ-10–11 ב-v2. לא נוצר pool זמני.
- **סיכונים של v2:** ‏preview. ‏home על tmpfs נספר בזיכרון של ה-pod, כך שאי אפשר להשתמש ב-PVC/emptyDir משותף בין containers. ‏OpenClaw מזהיר על הרשאות של `/tmp` ושל `$HOME` (מסוג group-writable), ולכן כתיבת ה-log לקובץ מושבתת, אבל ה-gateway עובד.

### 3. אחסון מקומי וגיבוי מוצפן
- ‏tenant הבדיקה (`t-exp`) רץ עם home על emptyDir, בלי PVC.
- **גיבוי:** ‏`tar` של `~/.openclaw` (כולל ה-SQLite של ה-agent, ה-sessions והזיכרון), הצפנה ב-AES-256 (‏openssl pbkdf2, המפתח ב-`secrets/backup.key` עם chmod 600). הגיבוי לקח 3.4 שניות ושקל 309KB.
- **שחזור ל-pod חדש:** מחקנו את ה-pod וה-emptyDir. ה-pod החדש מחכה לסימן `/tmp/restored`, הקובץ נפרס תוך 1.9 שניות, ומהמחיקה ועד Ready עברו **29.1 שניות**. ה-agent ענה נכון על מילת הקוד מהשיחה הקודמת (PURPLE-HERON-42), כלומר הזיכרון וה-session שוחזרו.
- **Blob:** נוצר storage account בשם `stjustupg1bk` ‏(Standard LRS, בלי shared key) ו-container בשם `tenant-backups`. אבל `publicNetworkAccess=Disabled`, כנראה בגלל policy של MCAP, ולכן ההעלאה מה-box נכשלה. השחזור נבדק מאותו קובץ מוצפן מקומית. כדי לגבות מה-cluster צריך Private Endpoint ל-Blob מתוך ה-VNet של AKS (כ-$7 לחודש). זה שירות בתשלום, ולכן לא נוצר בלי אישור.
- **לפרודקשן:** לגבות SQLite עם `.backup` או אחרי quiesce, ולא בהעתקה חמה של קבצי ה-WAL. לגבות בכל הירדמות (scale-to-zero) ובכל N דקות.

### 4. גישה ל-API server: נחסמה
- **שורש הבעיה:** ה-DNS של ה-box החזיר IP סינתטי ל-FQDN של ה-API, ולכן חסמנו IP שגוי. ה-endpoint האמיתי (`kubectl get endpoints kubernetes`) הוא `74.178.156.210:443`.
- אחרי שהוספנו את ה-IP הנכון ל-`except` ב-NetworkPolicy, גם `kubernetes.default.svc` (הנתיב עם DNAT) וגם ה-IP הישיר נחסמים (timeout), ו-`api.github.com` עדיין מחזיר 200. ‏Calico GlobalNetworkPolicy לא נדרש, וה-CRD ‏`crd.projectcalico.org/v1` אינו API שמיועד לכתיבה ישירה.
- **לפרודקשן:** ה-IP של ה-API יכול להשתנות. לכן: ‏API Server VNet Integration (או private cluster) ועוד authorized IP ranges, ובנוסף GlobalNetworkPolicy גנרי. לא יצרנו את ה-cluster מחדש.

### 5. שכן רועש
- ב-`t-exp` (v2, ‏limit 2 CPU ו-2Gi): 2 תהליכים שמעמיסים CPU ב-100%, ותהליך שמקצה 64MB כל 0.3 שניות.
- ב-`t-a1` (השכן, v1): תור עם המודל לקח 6.0–6.9 שניות בלי עומס ו-**9.3–10.4 שניות** עם העומס (כ-+50%). ‏`/healthz` עלה מ-25ms ל-44ms. לא היו restarts ב-a1, והזיכרון שלו לא נפגע (ה-VM של Kata מגביל את השכן ל-limit שלו).
- **מסקנה:** זיכרון מבודד היטב. ‏CPU דולף בין tenants כשה-limit של כל אחד שווה לכל הצומת. בפרודקשן: ‏CPU limit של כ-1 לכל tenant ועוד מרווח, או CPU Manager static, ו-overcommit מבוקר.

### 6. אוטומציה של MCAP
- ב-Activity Log של המנוי לא נמצאו ב-7 הימים האחרונים פעולות `managedClusters/stop` או deallocate.
- נמצא Automation Account בשם `johnny-autostart` ב-`OPENCLAW-LAB-RG`. לא נגענו בו.
- ה-AKS של CraftDock (`aks-craftdock-dev`) נמצא במצב Stopped. לא ידוע מי עצר אותו, ולא נגענו בו.
- ה-cluster שלנו במצב Running.
- **מה נשמר אם ה-cluster נעצר:** ‏a1 על PVC (Azure Disk) נשמר. ‏tenants על emptyDir מאבדים state, ולכן חייבים גיבוי לפני כל עצירה או הירדמות.

### 7. מצב בסוף
- ה-cluster רץ עם צומת אחד D2as_v6 (כ-$0.11 לשעה). ‏a1 רץ, ‏a2 על 0, וה-deployment של t-exp נמחק (ה-namespace נשאר).
- **הוצאה:** ה-Cost API החזיר 429. ההערכה היא כ-$2 עד עכשיו (צומת כ-1.5 שעות, pool זמני של 16GiB לזמן קצר, ו-tokens), הרבה מתחת ל-$160.



### COGS מעודכן ללקוח לחודש (14.12, לפי המדידות של שלב 2)
ההנחות: West Europe, ‏pay-as-you-go. ‏D4as_v6 (‏16GiB) עולה כ-$0.22 לשעה, כלומר כ-$161 לחודש. בכל רגע כשליש מהלקוחות ערים (scale-to-zero). מוסיפים כ-15% ל-pool חם, ו-tokens של gpt-4.1-mini לפי מדידה דרך ה-proxy (משתמש קל: כ-$1–3 לחודש, וזו עדיין הערכה).

| | tenants פעילים לכל צומת של 16GiB | תשתית לכל לקוח | עם pool חם, גיבוי ו-tokens |
|---|---|---|---|
| Kata v1 | 5 (נמדד) | כ-$11 | **כ-$13–16 (כ-₪43–53)** |
| Kata v2 (preview) | כ-10 (חישוב) | כ-$5.5 | **כ-$7–10 (כ-₪23–33)** |

שאלות פתוחות: הצפיפות של v2 עדיין לא נמדדה בפועל. גם היחס בין לקוחות ערים לרדומים הוא הנחה, ו-Private Endpoint ל-Blob (כ-$7 לחודש, משותף לכולם) מחכה לאישור.



## שלב 3 — 14.12.2026, 02:03–02:40 (שעון ישראל)

### 1. צפיפות של v2 — נמדד בפועל
צומת זמני: `Standard_D4as_v6` ‏(4 vCPU, ‏16GiB, כ-$0.22 לשעה). ה-allocatable הוא 11.15GiB ו-3.86 CPU. כל tenant עם request של 1Gi ו-250m, ‏limit של 2Gi ו-CPU ‏1, וקונפיג plugin-slim (3 plugins).
- **לפי scheduling:** נכנסו 10 pods עד שהבאים נשארו Pending (`Insufficient memory`). בזיכרון ה-request הצומת היה ב-97%.
- **בפועל, 10 לא יציבים.** כשהופעלו 10 tenants יחד ה-pods נכנסו ל-restarts (exit 255, כשלון של liveness/readiness) כי ה-CPU היה רווי: ה-startup של כל gateway צורך כ-2 vCPU למשך כ-30–70 שניות.
- **יציב: 6 tenants בצומת של 4 vCPU.** אחרי הורדה ל-6 היו 0 restarts, כולל כל מבחני הצ'אט והשכן הרועש. הוספת tenant שביעי ושמיני גרמה שוב ל-restarts אצל חלק מה-pods.
- **המסקנה:** מגבלת הצפיפות היא **CPU ולא זיכרון**. בצומת 16GiB יש זיכרון ל-10, אבל 4 vCPU מחזיקים באופן יציב כ-6 tenants ערים. הרחבה אפשרית: סדרת VM עם יותר vCPU ביחס לזיכרון, הפעלות מדורגות (לא יותר מ-1–2 startups במקביל לצומת), ו-timeouts נדיבים יותר ב-liveness. לא נבדק.
- **זיכרון לכל tenant (נמדד בתוך ה-VM של Kata):** ‏idle: ‏**כ-790MB** בשימוש, ‏RSS של ה-gateway כ-625MB. אחרי תור צ'אט: **כ-1,080–1,145MB** (התור הורץ דרך CLI שמפעיל תהליך node נוסף, ולכן זה גבול עליון). ‏CPU ב-idle: כ-1.9% מ-2 vCPU.
- **6 תורים במקביל דרך ה-proxy:** ‏4 מתוכם 17 שניות, ואחד 22.9, אחד 44.6 ואחד 101 שניות. גם ה-CLI בכל תור הוא תהליך כבד, ולכן המדד מצביע על רוויית CPU. הבדיקה הנכונה היא דרך WebSocket של ה-gateway, ולא עשינו אותה. ‏76 בקשות עברו ב-proxy בלי שגיאות, בלי restarts ובלי OOM.
- **הצומת הזמני נמחק** (`kata16`), וגם ה-namespaces של הבדיקה.

### 2. משתמש חוזר: claim של pod חם ושחזור state
pod חם (v2, ‏plugin-slim) רץ וממתין. מילת הקוד לפני השחזור: `UNKNOWN`.
| שלב | זמן |
|---|---|
| הורדה מוצפנת מ-Blob בתוך ה-cluster (דרך ה-Private Endpoint) | כ-2.8 שניות |
| פענוח ופריסה של ה-state ל-pod | 1.9 שניות |
| restart בתוך התהליך (`SIGUSR1`) עד `/startupz` מוכן | 9.1 שניות |
| תור ראשון (כולל CLI) | 8.8 שניות |
| **סה"כ עד תשובה ראשונה** | **כ-23 שניות** (קצת יותר מהיעד של 20) |

- פריסת ה-state לתוך gateway שרץ **בלי restart לא עובדת**: התשובה הייתה ריקה, כי ה-SQLite הפתוח מצביע לקבצים הישנים.
- עם `kill -USR1 1` ה-gateway עושה restart בתוך אותו תהליך ובלי להרים pod. אחרי זה **מילת הקוד שוחזרה: `PURPLE-HERON-42`**.
- בצ'אט אמיתי דרך WebSocket אין עלות של CLI. הערכה: כ-15–18 שניות עד תשובה, אבל לא נמדד.
- אפשרות עתידית: להכניס למנוע את הכמות הנדרשת של restore ב-startup, ולהעביר את ה-state מראש (prefetch) לפני ה-claim.

### 3. גיבוי ל-Blob דרך Private Endpoint
- נוצרו: `pe-justup-g1-blob` ב-subnet של ה-AKS, ‏Private DNS zone בשם `privatelink.blob.core.windows.net` עם link ל-VNet, ו-managed identity בשם `id-justup-backup` עם federated credential ל-`justup-cp:backup` ועם התפקיד Storage Blob Data Contributor על ה-storage account. בלי מפתחות.
- מתוך pod ב-cluster: ה-DNS של ה-storage מחזיר `10.224.0.6`, כניסה עם workload identity הצליחה (`login_ok`), וה-container `tenant-backups` נוצר מתוך ה-cluster.
- **העלאה: 2.8 שניות, הורדה: 2.8 שניות, ובדיקת sha256: זהה.** מה-box (דרך האינטרנט) עדיין חסום (`blocked by network rules`), וזה הרצוי.
- עלות: כ-$7 לחודש ל-Private Endpoint, משותף לכל הלקוחות.
- ה-pod `backup` נמחק בסוף (נשארו ה-identity וה-PE).

### 4. CPU limit של 1 לכל tenant ושכן רועש
כל ה-tenants של שלב 3 רצו עם `limits.cpu: 1`. בדיקה: ב-d1 שני תהליכי CPU ב-100% ותהליך שמקצה זיכרון, ובדיקת תור ו-healthz ב-d2.
| | תור (שניות) | healthz |
|---|---|---|
| בסיס | 4.5–9.0 | 12ms |
| עם שכן רועש | 4.4–5.1 | 10ms |
ב-v2 עם CPU limit של 1 **אין השפעה** על השכן (בשלב 2 ללא limit היה +50%), ולא היו restarts. הבדיקה בוצעה בעומס של 6 tenants.

### 5. מצב בסוף
- ‏AKS: צומת אחד D2as_v6, ‏tenant a1 (v1 על PVC) והמודל proxy. ‏a2 על 0. ‏namespaces של הבדיקה נמחקו.
- **הוצאה עד עכשיו:** ה-Cost API לא החזיר נתונים. ההערכה: כ-$3 (צומת אחד כ-3.5 שעות, צומת של 16GiB כ-35 דקות, ‏PE, ‏tokens). מתחת ל-$160 בהרבה.

### COGS לפי המדידות של שלב 3
צומת 16GiB (D4as_v6) עולה כ-$160 לחודש. הנחות: כשליש מהלקוחות ערים בכל רגע (scale-to-zero), ‏+15% ל-pool חם, ‏$1.5 ל-Private Endpoint ול-control plane (משותפים), ו-$1–3 ל-tokens.
| | tenants ערים יציבים לצומת | לקוחות לצומת (עם 1/3 ערים) | תשתית ללקוח | **סה"כ ללקוח לחודש** |
|---|---|---|---|---|
| Kata v1 | 5 | 15 | $10.7 | **$14–17 (₪47–56)** |
| Kata v2 | 6 (נמדד) | 18 | $8.9 | **$12–14 (₪40–47)** |
| v2 אחרי אופטימיזציה של CPU (8 ערים, מוערך) | 8 | 24 | $6.7 | **כ-$10–12 (₪33–40)** |

**שימו לב:** ההערכה הקודמת (שלב 2) של $7–10 ל-v2 הניחה 10 ערים בצומת, וזה לא מחזיק כי ה-CPU הוא המגבלה. המספר המעודכן גבוה יותר. הנחות פתוחות: ה-awake ratio, ו-8 ערים בצומת טרם נבדק.



## שלב 4 — 14.12.2026, 02:36–03:20 (שעון ישראל)

### 1. סרגל startups: סידורי, ובדיקות httpGet
- `gen-v3.sh`: tenant נוצר רק אחרי שהקודם היה Ready ועוד 60 שניות מנוחה, כלומר startup אחד בכל פעם. ה-probes הוחלפו מ-`exec node` (תהליך node חדש בכל בדיקה) ל-**httpGet** על `/startupz` ו-`/healthz`, עם `startupProbe.failureThreshold=120`, ועם liveness עם timeout של 30 שניות ו-6 כשלונות. ה-probes האלה עובדים מול NetworkPolicy ו-Kata.
- ה-startup הסידורי לוקח כ-25 שניות לכל tenant בצומת חם (כ-50 שניות לראשון, בגלל משיכת ה-image).
- **תוצאה על D4as_v6 (4 vCPU, ‏16GiB):** יציבים **6**, ו-7 גרם שוב ל-restarts (6 restarts ו-3 pods לא ready), בדיוק כמו בשלב 3. **סרגל ה-startups לא העלה את הצפיפות.** המסקנה מתוקנת: הגבול אינו שיא CPU של startup אלא כנראה זיכרון בפועל של ה-VMs על הצומת. VM של v2 מוגדר לפי ה-limit (‏2Gi), ו-allocatable בצומת של 16GiB הוא כ-11Gi.

### 2. השוואת VM (מחירים מ-Retail Prices API, West Europe)
| SKU | vCPU / GiB | $ לשעה | $ לחודש | tenants ערים יציבים | $ לחודש ל-slot |
|---|---|---|---|---|---|
| D4as_v6 | 4 / 16 | 0.220 | 161 | **6** | **26.8** |
| **D8as_v6** | 8 / 32 | 0.439 | 320 | **16** (17 גרם ל-restarts) | **20.0** |
| F4as_v6 | 4 / 8 | 0.330 | 241 | לא נבדק | — |
| F8as_v6 | 8 / 16 | 0.661 | 483 | לא נבדק | — |
| D4ads_v6 / D8ads_v6 | 4 / 16, ‏8 / 32 | 0.276 / 0.552 | — | לא נבדק | — |

ה-F-series יקרה יותר לכל vCPU ויש בה פחות זיכרון, ולכן לא נבדקה. ה-slot הוא tenant ער יציב. הצומת הגדול זול ב-25% ל-slot ומחזיק 2.7 פעמים יותר tenants, כי העלות הקבועה של המערכת מתחלקת על יותר tenants.
**המלצה: D8as_v6 (‏16 slots).** לבדיקה הבאה: memory limit נמוך יותר ל-v2 (1.25–1.5Gi), שאולי יעלה את הצפיפות. לא נבדק.

### 3. צ'אט אמיתי דרך WebSocket (בלי CLI)
לקוח WS קטן (`wschat.js`): ‏`connect`, ואז `chat.send`, ואז המתנה ל-`chat final`. ה-connect לוקח 50–150ms.
- **tenant בודד:** תשובה ראשונה 3.4 עד 7.4 שניות, ואחר כך 1.4–3.4 שניות.
- **כל ה-tenants ערים ושולחים הודעה באותו רגע, 2 סבבים:**
  - D4 עם 6: **חציון 2.4s, ‏p90 2.5s, מקסימום 2.7s**, ‏0 שגיאות, ‏0 restarts.
  - D8 עם 16: **חציון 2.8s, ‏p90 4.1s, מקסימום 4.5s**, ‏0 שגיאות, ‏0 restarts.
- **שני צווארי בקבוק שנמצאו בדרך (לא בצומת):**
  1. ה-deployment של gpt-4.1-mini הוגבל ל-20K TPM, ובעומס חזרו 429 (תורים של 15–110 שניות). הוגדל ל-300K TPM, אותו מודל, בלי עלות קבועה.
  2. ה-model proxy (‏CPU limit של 0.5) היה צוואר בקבוק: ב-16 תורים במקביל החציון היה 22.8 שניות. אחרי העלאה ל-1.8 CPU: ‏2.8 שניות. בפרודקשן ה-proxy צריך לרוץ בצומת משלו ועם replicas.

### 4. משתמש חוזר דרך WebSocket (pod חם v2, שחזור מ-Blob דרך ה-Private Endpoint)
| | ריצה 1 | ריצה 2 |
|---|---|---|
| הורדה מוצפנת מ-Blob בתוך ה-cluster | 3.5s | 2.9s |
| פענוח ופריסה ל-pod | 1.8s | 1.7s |
| restart פנימי (`SIGUSR1`) עד `/startupz` | 8.8s | 8.7s |
| תור ראשון (כולל `kubectl exec`) | 9.0s (תשובת WS: 7.4s) | 4.8s (תשובת WS: 3.4s) |
| **סה"כ עד תשובה ראשונה** | **23.0s** | **18.1s** |

מילת הקוד `PURPLE-HERON-42` שוחזרה בשתי הריצות, והתשובה לפני השחזור הייתה `UNKNOWN`. הרכיב הגדול שנשאר הוא ה-restart של כ-9 שניות.

### 5. מצב בסוף
נמחקו ה-pools הזמניים (`k4`, ‏`k8`), ה-namespaces של הבדיקה ו-pod ה-backup. נשארו: צומת אחד D2as_v6, ‏tenant a1, וה-model proxy (עם limit של 1.8 CPU, בלי עלות נוספת). ה-deployment של המודל נשאר על 300K TPM.
**הוצאה עד עכשיו:** כ-$5 (הערכה; ה-Cost API לא החזיר נתונים).

### COGS מעודכן ללקוח לחודש (v2)
הנחות: כשליש מהלקוחות ערים בכל רגע, ‏+15% ל-pool חם, ‏$1.5 ל-Private Endpoint ול-control plane המשותפים, ו-$1–3 ל-tokens.
| SKU | slots | לקוחות לצומת (שליש ערים) | תשתית ללקוח | **סה"כ ללקוח לחודש** |
|---|---|---|---|---|
| D4as_v6 | 6 | 18 | $8.9 | **$13–15 (₪44–50)** |
| **D8as_v6 (מומלץ)** | 16 | 48 | $6.7 | **$10–12 (₪34–41)** |

אם חצי מהלקוחות ערים בכל רגע: ב-D8 כ-$14–16 (₪47–54). זה המשתנה שהכי משפיע, והוא עדיין הנחה.

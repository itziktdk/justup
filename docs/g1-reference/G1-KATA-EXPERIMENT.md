# G1 — ניסוי Kata: כמה לקוחות על AKS משותף

> מסמך ניסוי לבדיקת ההיתכנות (G1) של JustUp.ai. נכתב ב-14.12.2026.
> **אישור:** איציק אישר להריץ את הבדיקה במבנה של צומת משותף עם Kata, בתקציב של עד כ-$160 (כ-₪530) ל-14 יום.
> **מיקום:** ‏RG חדש בשם `rg-justup-g1` ב-swedencentral, במנוי MCAP. הקוד והסקריפטים נמצאים ב-`/workspace/justup-g1/`.

## 1. מה בודקים

**השינוי מהתכנון הקודם:** במקום VM נפרד לכל לקוח, כמה לקוחות רצים על אותו node pool ב-AKS. כל tenant מקבל pod משלו עם OpenClaw, וה-pod מבודד ב-**AKS Pod Sandboxing** (Kata Containers עם `runtimeClassName: kata-vm-isolation`). כל pod רץ בתוך VM קטן משלו, עם kernel נפרד. בנוסף, עוזר אישי שלא בשימוש נכבה (**scale-to-zero**), ומתעורר כשמגיעה הודעה דרך ה-Chat Gateway או דרך webhook של Telegram.

**השערות:**
- **H1, צפיפות:** ‏tenant במנוחה צורך בערך 1.6–1.8GiB מהצומת: ‏pod VM של 1–1.2GiB, ועוד 600Mi של overhead קבוע ב-`kata-vm-isolation`. לכן צומת של 16GiB יחזיק לפחות 6 tenants פעילים. עם `kata-vm-isolation-v2` (preview, ‏overhead של 32Mi) ייכנסו יותר.
- **H2, כמה עוזרים:** כל agent נוסף באותו tenant מוסיף עד כ-150MiB, כך ש-tenant עם 5 עוזרים נכנס במגבלה של 1.5GiB.
- **H3, השכמה:** ‏tenant ישן מתעורר, ‏image כבר בצומת, ומחזיר תשובה ראשונה תוך 20 שניות ב-p95. הפעלה קרה, כשה-image לא בצומת, לוקחת פחות מ-3 דקות.
- **H4, בידוד:** ‏tenant לא יכול לגשת לקבצים, לתהליכים, לרשת או לסודות של tenant אחר, לא ל-metadata של Azure (IMDS), ולא ל-kernel של הצומת.
- **H5, כלכלה:** העלות ל-tenant פעיל נמוכה משמעותית מ-VM נפרד (B2s עולה כ-$32 לחודש). את זה מחשבים מתוך H1 ו-H3.

**מחוץ להיקף ב-G1:** מודל אמיתי (משתמשים ב-stub), תשלומים, Chat Gateway מלא (רק אב-טיפוס של השכמה), ו-WhatsApp.

## 2. דרישות טכניות (מתוך התיעוד של Microsoft)
המקורות: [Use Pod Sandboxing](https://learn.microsoft.com/en-us/azure/aks/use-pod-sandboxing) ו-[Pod Sandboxing considerations](https://learn.microsoft.com/en-us/azure/aks/considerations-pod-sandboxing).
- **מערכת הפעלה:** רק Azure Linux (`--os-sku AzureLinux`). ‏Ubuntu ו-Windows לא נתמכים.
- **סוג VM:** ‏Generation 2 עם תמיכה ב-nested virtualization. סדרת **B (‏Bsv2 ו-Basv2) לא נתמכת**, כי אין בה nested virtualization. סדרות Dasv5, Dalsv6, Dasv6, Easv6 ו-Dsv5 נתמכות.
- **מגבלות:** אין FIPS, אין Trusted Launch, אין Arm64, ואין host-network.
- **גרסאות:** ‏Azure CLI מגרסה 2.80 ומעלה (על התיבה מותקנת 2.91), ו-Kubernetes מגרסה 1.27 ומעלה.
- **גודל ה-VM של ה-pod:** נקבע לפי `limits.memory` של ה-pod. אם לא מוגדרת מגבלה, הגודל הוא 2GiB. מגבלת CPU חלקית מעוגלת למעלה ל-vCPU שלם.
- **overhead:** ב-`kata-vm-isolation` (GA) יש overhead קבוע של **600Mi** לכל pod, מעבר לגודל ה-VM. ב-`kata-vm-isolation-v2` (preview) הוא **32Mi**. ‏v2 דורש רישום של `KataVMIsolationV2Preview` **לפני** שיוצרים את ה-node pool, ‏Kubernetes 1.34 ומעלה, ו-node image מגרסה `202611.13.0` ומעלה.
- **מגבלה שנוגעת לנו:** ל-D2as_v5 אפשר לחבר רק 4 דיסקים. אם לכל tenant יש PVC על Azure Disk, מספר ה-tenants לצומת מוגבל לפי זה. בודקים חלופה בניסוי E6.

## 3. התשתית
| רכיב | בחירה | למה |
|---|---|---|
| RG | `rg-justup-g1` ב-swedencentral, עם התגים `project=justup`, `phase=g1`, `expires=2026-12-28` | הפרדה מלאה. לא נוגעים ב-`rg-craftdock-dev`, ב-`openclaw-lab-rg` או ב-`johnny-vm` |
| תקציב | Azure Budget על ה-RG: ‏$160, עם התראות ב-50%, 80% ו-100% | שומר על הגבול שאושר |
| AKS | ‏Free tier, ‏Azure Linux, ‏`--workload-runtime KataVmIsolation` | בלי עלות על ה-control plane |
| Pool ‏`kata` (system) | 1× **Standard_D2as_v5** (‏2 vCPU, ‏8GiB, ‏$0.092 לשעה), דיסק מערכת 32GB | הגודל הזול ביותר שנתמך ויש בו 8GiB. ‏D2als_v6 זול יותר ($0.086), אבל עם 4GiB כמעט לא נשאר מקום ל-tenants |
| Pool לצפיפות (זמני) | 1× **Standard_D4as_v5** (‏16GiB, ‏$0.184 לשעה) לכ-48 שעות, ואם v2 זמין, pool של v2 | מדידת tenants לצומת. ‏Pool נפרד שיווצר אחרי רישום ה-preview |
| Image | `ghcr.io/openclaw/openclaw:2026.12.10` (רשמי, גרסה נעולה) | בלי ACR, ובלי עלות נוספת |
| מודל | stub בלבד, בלי מפתחות | בלי הוצאה על מודלים |
| ניטור | metrics-server, ‏`kubectl top`, ו-`free` בתוך ה-VM של ה-pod | בלי Log Analytics |

**ה-tenant:** לכל tenant יש namespace ‏`t-<id>`, ‏Deployment עם `replicas: 1`, ‏`strategy: Recreate`, ‏`runtimeClassName: kata-vm-isolation` ו-`automountServiceAccountToken: false`. ה-pod רץ כ-non-root, עם root filesystem לקריאה בלבד ובלי capabilities. יש לו PVC לנתונים, Secret עם טוקן ה-gateway (נוצר אקראית ונשמר רק ב-Kubernetes וב-`/workspace/justup-g1/secrets` עם הרשאות 600), ו-NetworkPolicy שחוסמת הכול כברירת מחדל.

## 4. הניסויים
| # | ניסוי | מה מודדים |
|---|---|---|
| E1 | ‏tenant אחד במנוחה | RAM ו-CPU מתוך cgroup של ה-pod בצומת, ‏`free` בתוך ה-VM של ה-pod, ו-allocatable של הצומת לפני ואחרי |
| E2 | ‏tenant בזמן שיחה, דרך stub | שיא RAM ו-CPU בשיחה, כש-stub מדמה מודל ומחזיר תשובה ב-streaming |
| E3 | 1, 3 ו-5 agents ב-tenant אחד | RAM ו-CPU במנוחה ובשיחה, וה-`limits.memory` שנדרש |
| E4 | ‏tenants לצומת | מוסיפים tenants עד ש-pod נשאר Pending או עד שיש עומס זיכרון, ב-D2as_v5 וב-D4as_v5, וב-v2 אם זמין |
| E5 | הפעלה קרה | זמן מיצירת ה-pod עד ש-`/readyz` מוכן ועד תשובה ראשונה, עם image בצומת ובלי |
| E6 | השכמה (scale-to-zero) | זמן מ-`replicas 0→1` ועד תשובה ראשונה, כולל חיבור הדיסק. משווים Azure Disk PVC לאחסון מקומי עם שמירה ל-Blob |
| E7 | אב-טיפוס של השכמה | שירות קטן ב-control plane שמקבל הודעה ב-HTTP או webhook של Telegram, משכים את ה-tenant, ומעביר את ההודעה. מודדים זמן כולל, ושלא הולכות לאיבוד הודעות שהגיעו בזמן ההשכמה |
| E8 | בדיקות בידוד | לפי סעיף 5 |

כל מדידה רצה 5 פעמים לפחות, ומדווחים p50 ו-p95. התוצאות נשמרות ב-`/workspace/justup-g1/results/`.

## 5. בדיקות בידוד
מריצים מ-pod "תוקף" ב-namespace של tenant A, נגד tenant B ונגד הצומת. כל בדיקה צריכה **להיכשל** מבחינת התוקף.
1. **קבצים:** אין גישה לנתונים של tenant אחר (‏PVC, ‏`/var/lib/kubelet`, ‏hostPath). ‏`mount` ו-`/proc/mounts` לא מראים אחסון של אחרים.
2. **תהליכים:** ‏`ps` ו-`/proc` מראים רק את התהליכים של ה-pod עצמו. ‏`nsenter` ו-`kill` לתהליכים אחרים נכשלים.
3. **kernel:** ‏`uname -r` בתוך ה-pod שונה מה-kernel של הצומת, וזו ההוכחה שיש VM נפרד. גם `dmesg` וטעינת מודולים נכשלים.
4. **רשת:** עם NetworkPolicy שחוסם הכול, אין גישה ל-`t-B` (‏Service ו-IP של ה-pod), ל-kube-system, ל-API server או לצומת (kubelet בפורט 10250). מותרים רק DNS, ‏egress מוגדר ל-HTTPS, ו-ingress מה-namespace של ה-control plane.
5. **IMDS / metadata:** ‏`169.254.169.254` ו-WireServer ‏`168.63.129.16` חסומים, כך שאין דרך לקבל טוקן של managed identity של הצומת.
6. **סודות:** אין טוקן של service account ב-pod, ואין הרשאה ל-Secrets של namespace אחר. משתני הסביבה של tenant B לא נגישים.
7. **משאבים:** ‏tenant שמנסה להעמיס זיכרון או CPU נעצר במגבלה שלו (OOM בתוך ה-VM שלו) ולא פוגע ב-tenant B. מודדים את זמן התגובה של B בזמן העומס.

## 6. קריטריונים להצלחה
| קריטריון | עובר | נכשל |
|---|---|---|
| בידוד | כל 7 הבדיקות עוברות, וה-kernel של ה-pod שונה מזה של הצומת | בדיקה אחת שנכשלת חוסמת את המעבר ל-G2, עד שנמצא תיקון |
| צפיפות | לפחות 6 tenants פעילים בצומת של 16GiB (v1), ובממוצע לפחות 2.5GiB לכל tenant ברמת העלות | פחות מ-4 tenants: חוזרים לשקול VM לכל tenant, או v2 |
| השכמה | תשובה ראשונה תוך 20 שניות או פחות (p95), כשה-image בצומת | יותר מ-45 שניות: שוקלים מאגר חם, או בלי scale-to-zero |
| כמה עוזרים | 5 agents במגבלה של 1.5GiB או פחות | יותר מ-2GiB |
| עלות | עלות tenant פעיל ממוצע נמוכה ממחצית העלות של VM נפרד (B2s ודיסק, כ-$35 לחודש) | לא נמוכה |
| תקציב | כל הבדיקה עולה פחות מ-$160 | חריגה: עוצרים ומדווחים |

## 7. עלות משוערת ל-14 יום (swedencentral)
| רכיב | חישוב | USD |
|---|---|---|
| Pool ‏kata, ‏D2as_v5, ‏24/7 | 336 שעות × $0.092 | 30.91 |
| דיסק מערכת P4 (32GB) | $5.81 לחודש | 2.67 |
| Pool לצפיפות, D4as_v5, ‏כ-48 שעות, ודיסק | 48 × $0.184 + $0.38 | 9.21 |
| Standard Load Balancer (כולל 5 כללים) | 336 × $0.025 | 8.40 |
| Public IP ליציאה | 336 × $0.005 | 1.68 |
| דיסקי PVC ‏(E1, ‏4GiB, עד כ-8) | ‏$0.30 לחודש לכל דיסק | ~1.00 |
| מודלים | stub | 0 |
| **סה"כ** | | **~$54 (~₪179)** |
| עם 30% לבלת"ם | | **~$70 (~₪233)** |
| התרחיש הגרוע: pool הצפיפות פועל 24/7 | | ~$111 (~₪369) |

מחירים מ-Azure Retail Prices API, נבדקו ב-14.12.2026. שער: 1 USD = 3.3212 ILS. לא כולל מע"מ. ‏Free tier של AKS, ובלי Log Analytics, ‏APIM או ACR.

## 8. סיכונים ושאלות פתוחות
- **Automation במנוי MCAP:** ב-9.12 היא עצרה את AKS ואת Postgres של CraftDock בסביבות חצות. אם זה יקרה גם כאן, מדידות ארוכות ייקטעו. צריך לבדוק אם זה חוזר כל לילה.
- **מגבלת דיסקים לצומת:** 4 ב-D2as_v5. כנראה נצטרך אחסון מקומי עם גיבוי ל-Blob, או צמתים גדולים יותר.
- **SQLite:** ‏OpenClaw דורש אחסון מקומי או block, ולא NFS או SMB. ‏Kata מגביל IOPS ב-Azure Files ובדיסק SSD מקומי, אז צריך למדוד.
- **Telegram עם scale-to-zero:** הקבלה חייבת להיות ב-webhook ל-control plane, כי pod ישן לא יכול לעשות polling. צריך לבדוק איך OpenClaw מקבל עדכון שמגיע מבחוץ.
- **v2 (preview):** תלוי ב-node image ‏`202611.13.0` ב-swedencentral. אם הוא לא זמין, הצפיפות נמדדת רק ב-v1.

## 9. סטטוס ביצוע (14.12.2026 בלילה)
**סטיות מהתכנון:**
- **אזור:** ‏AKS הוקם ב-westeurope, כי swedencentral החזיר `AKSCapacityHeavyUsage`.
- **גודל צומת:** ‏D2as_v6 במקום D2as_v5, שחסום במנוי ב-westeurope.
- **מודלים:** במקום stub משתמשים ב-gpt-4.1-mini אמיתי ב-Azure OpenAI, באישור של איציק. הגישה עוברת דרך model-proxy עם Workload Identity ובלי מפתחות, כי `disableLocalAuth` הוא policy של MCAP.

התוצאות המלאות נמצאות ב-`/workspace/justup-g1/RESULTS.md`. בקצרה:
- **בידוד:** ה-kernel של ה-pod נפרד, ו-IMDS ו-tenant שכן חסומים. ה-API server עדיין נגיש ברשת וצריך לחסום אותו.
- **השכמה:** כ-46 שניות. זה לא עומד ביעד של 20 שניות, ורוב הזמן הוא האתחול של OpenClaw.
- **עוזרים נוספים:** כ-42MiB לכל agent. עובר.
- **צפיפות:** ב-v1 נכנסים 5 tenants לצומת של 16GiB. זה מתחת ליעד של 6. ‏v2 עוד לא נבדק עד הסוף.


## סטטוס אחרי שלב 2 (14.12.2026)
| השערה או בדיקה | תוצאה |
|---|---|
| התעוררות עד 20 שניות | **עובר רק עם pool חם** (claim בכ-0.4 שניות). ‏cold start: ב-v1 כ-43–50 שניות, ב-v2 כ-27 |
| Kata v2 | **עובד** (תוקן ה-emptyDir שהוא tmpfs לכל container). ה-overhead הוא 32Mi |
| צפיפות | v1: ‏2 tenants בצומת של 8GiB ו-5 בצומת של 16GiB (נמדד). v2: כ-4 וכ-10 (חישוב) |
| בידוד מה-API server | **עובר** (NetworkPolicy עם ה-IP הנכון של ה-endpoint) |
| שכן רועש | זיכרון: עובר. CPU: האטה של כ-50%, ולכן צריך limits קטנים יותר |
| שחזור מגיבוי | **עובר**: כ-29 שניות, כולל זיכרון ו-session. ‏Blob ממתין ל-Private Endpoint |
| עצירה לילית של MCAP | לא נמצאה עבור ה-cluster שלנו |

הפירוט המלא נמצא ב-`RESULTS.md`.


### COGS מעודכן ללקוח לחודש (14.12, לפי המדידות של שלב 2)
ההנחות: West Europe, ‏pay-as-you-go. ‏D4as_v6 (‏16GiB) עולה כ-$0.22 לשעה, כלומר כ-$161 לחודש. בכל רגע כשליש מהלקוחות ערים (scale-to-zero). מוסיפים כ-15% ל-pool חם, ו-tokens של gpt-4.1-mini לפי מדידה דרך ה-proxy (משתמש קל: כ-$1–3 לחודש, וזו עדיין הערכה).

| | tenants פעילים לכל צומת של 16GiB | תשתית לכל לקוח | עם pool חם, גיבוי ו-tokens |
|---|---|---|---|
| Kata v1 | 5 (נמדד) | כ-$11 | **כ-$13–16 (כ-₪43–53)** |
| Kata v2 (preview) | כ-10 (חישוב) | כ-$5.5 | **כ-$7–10 (כ-₪23–33)** |

שאלות פתוחות: הצפיפות של v2 עדיין לא נמדדה בפועל. גם היחס בין לקוחות ערים לרדומים הוא הנחה, ו-Private Endpoint ל-Blob (כ-$7 לחודש, משותף לכולם) מחכה לאישור.


## עדכון שלב 3 (14.12.2026)
| בדיקה | תוצאה |
|---|---|
| צפיפות v2 בצומת D4as_v6 (4 vCPU, 16GiB) | נכנסים 10 לפי scheduling (זיכרון), **אבל יציבים רק 6**. המגבלה היא CPU של startups, לא זיכרון |
| זיכרון לכל tenant | idle כ-790MB, אחרי תור כ-1.1GB (בתוך ה-VM) |
| משתמש חוזר (pod חם + שחזור state) | **כ-23 שניות** עד תשובה ראשונה, ומילת הקוד שוחזרה. דורש `SIGUSR1` restart אחרי הפריסה |
| גיבוי דרך Private Endpoint עם workload identity | **עובד**: העלאה והורדה כ-2.8 שניות כל אחת, בלי מפתחות, והגישה הציבורית חסומה |
| CPU limit 1 + שכן רועש | **אין השפעה** על השכן (4.4–5.1s מול 4.5s בסיס) |
| COGS ללקוח לחודש | v1: $14–17. v2: $12–14, ועד $10–12 אחרי אופטימיזציה של CPU |

הפירוט המלא ב-`/workspace/justup-g1/RESULTS.md`.


## עדכון שלב 4 (14.12.2026)
| בדיקה | תוצאה |
|---|---|
| סרגל startups (סידורי, ‏httpGet probes) על D4as_v6 | **לא העלה את הצפיפות**: יציבים 6, ו-7 גורם ל-restarts. הגבול כנראה זיכרון, לא CPU |
| D8as_v6 (8 vCPU, ‏32GiB, ‏$0.439 לשעה) | **16 tenants יציבים** (17 לא). עלות $20 ל-slot לחודש מול $26.8 ב-D4 |
| צ'אט WebSocket, כולם שולחים בו זמנית | D4 עם 6: חציון 2.4s. ‏D8 עם 16: חציון 2.8s ו-p90 4.1s, בלי restarts |
| משתמש חוזר דרך WS | **18–23 שניות** עד תשובה ראשונה, ומילת הקוד שוחזרה |
| צווארי בקבוק שנמצאו | ‏20K TPM בדיפלוימנט (הועלה ל-300K), ו-CPU של ה-model proxy (הועלה ל-1.8) |
| COGS ללקוח לחודש (v2) | **D8as_v6: $10–12 (₪34–41)**, ‏D4as_v6: $13–15 |

**המלצה:** D8as_v6 עם v2. הפירוט ב-`/workspace/justup-g1/RESULTS.md`.

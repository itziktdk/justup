import type {
  Assistant,
  Card,
  Guardrail,
  KbFile,
  Kind,
  Lead,
  PaletteId,
  SkillId,
  State,
  Telegram,
  Thread,
  Tone,
} from './types'

export const PALETTES: { id: PaletteId; label: string; a: string; b: string }[] = [
  { id: 'ink', label: 'ירוק', a: '#00C96F', b: '#00C96F' },
  { id: 'blue', label: 'כחול', a: '#2F80FF', b: '#2F80FF' },
  { id: 'amber', label: 'כתום', a: '#FF8A1F', b: '#FF8A1F' },
  { id: 'rose', label: 'ורוד', a: '#FF5C8A', b: '#FF5C8A' },
  { id: 'violet', label: 'סגול', a: '#7A5CFF', b: '#7A5CFF' },
  { id: 'teal', label: 'טורקיז', a: '#14C4B4', b: '#14C4B4' },
]

export const TONES: { id: Tone; title: string; blurb: string }[] = [
  { id: 'warm', title: 'חם', blurb: 'בגובה העיניים, עם חיוך קטן' },
  { id: 'direct', title: 'קצר', blurb: 'פחות מילים, ישר לעניין' },
  { id: 'calm', title: 'רגוע', blurb: 'דבר אחד בכל פעם' },
  { id: 'sharp', title: 'חד', blurb: 'מדייק, בלי קישוטים' },
]

export const SKILLS: { id: SkillId; title: string; detail: string }[] = [
  { id: 'search', title: 'חיפוש', detail: 'למצוא תשובה בחומר שנתתם' },
  { id: 'calendar', title: 'יום', detail: 'לסדר זמן ומשימות' },
  { id: 'docs', title: 'מסמכים', detail: 'לקרוא טקסט ולסכם' },
  { id: 'tables', title: 'טבלאות', detail: 'להשוות ולהציג סדר' },
  { id: 'mail', title: 'טיוטות', detail: 'להכין הודעה לפני ששולחים' },
]

export const PERSONAS: {
  id: string
  title: string
  blurb: string
  kind: Kind
  tone: Tone
  skills: SkillId[]
  subtitle: string
  palette: PaletteId
}[] = [
  {
    id: 'personal',
    title: 'עוזר אישי',
    blurb: 'יום־יום, כתיבה, וקצת סדר בראש',
    kind: 'personal',
    tone: 'warm',
    skills: ['calendar', 'docs', 'mail'],
    subtitle: 'עוזר אישי',
    palette: 'blue',
  },
  {
    id: 'calm',
    title: 'חוקר שקט',
    blurb: 'מסביר לאט, בלי רעש',
    kind: 'personal',
    tone: 'calm',
    skills: ['search', 'docs'],
    subtitle: 'הסברים ובהירות',
    palette: 'teal',
  },
  {
    id: 'writer',
    title: 'עורך כתיבה',
    blurb: 'מוצא את המשפט הנכון',
    kind: 'personal',
    tone: 'sharp',
    skills: ['docs', 'mail'],
    subtitle: 'ניסוח',
    palette: 'rose',
  },
  {
    id: 'sales',
    title: 'סוכן מכירות',
    blurb: 'עונה ללקוחות ואוסף פניות',
    kind: 'business',
    tone: 'warm',
    skills: ['search', 'mail', 'docs'],
    subtitle: 'סוכן ללקוחות',
    palette: 'violet',
  },
  {
    id: 'support',
    title: 'תמיכה',
    blurb: 'פותר בעיות בלי להבטיח יותר מדי',
    kind: 'business',
    tone: 'calm',
    skills: ['docs', 'search'],
    subtitle: 'תמיכה ללקוחות',
    palette: 'ink',
  },
]

export const PROMPTS = [
  { id: 'day', label: 'לסדר את היום', text: 'תעזרו לי לסדר יום עמוס. מה קודם?' },
  { id: 'thanks', label: 'הודעת תודה', text: 'תנסחו הודעת תודה קצרה למארחים, חמה אבל לא ארוכה.' },
  { id: 'explain', label: 'הסבר פשוט', text: 'תסבירו בקצרה מה OpenClaw עושה כאן, בלי מונחים מיותרים.' },
  { id: 'code', label: 'דוגמת קוד', text: 'תכתבו פונקציה קטנה שמחזירה את שלוש המשימות הדחופות.' },
]

export function uid() {
  return Math.random().toString(36).slice(2, 10)
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function linkCode() {
  const pick = () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  return `${pick()}${pick()}-${pick()}${pick()}-${pick()}${pick()}`
}

export function paletteOf(id: PaletteId) {
  return PALETTES.find((item) => item.id === id) ?? PALETTES[0]
}

export function toneOf(id: Tone) {
  return TONES.find((item) => item.id === id) ?? TONES[0]
}

export const SAMPLE_NOTE = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800">
  <defs><linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7f1e4"/><stop offset="1" stop-color="#efe4cf"/></linearGradient></defs>
  <rect width="640" height="800" rx="40" fill="url(#p)"/>
  <rect x="46" y="46" width="548" height="708" rx="18" fill="#fffdf8"/>
  <g fill="none" stroke="#e7dcc6" stroke-width="2">
    <path d="M92 168h456M92 248h456M92 328h456M92 408h456M92 488h456M92 568h456"/>
  </g>
  <text x="560" y="120" text-anchor="end" fill="#243049" font-family="Heebo, Arial" font-size="40" font-weight="700">פתק מהמקרר</text>
  <text x="560" y="210" text-anchor="end" fill="#3d4c66" font-family="Heebo, Arial" font-size="28">הצעה לנגה</text>
  <text x="560" y="290" text-anchor="end" fill="#3d4c66" font-family="Heebo, Arial" font-size="28">שיחה עם דני, רבע שעה</text>
  <text x="560" y="370" text-anchor="end" fill="#3d4c66" font-family="Heebo, Arial" font-size="28">לאסוף חליפה</text>
  <text x="560" y="450" text-anchor="end" fill="#8a6a32" font-family="Heebo, Arial" font-size="28">הליכה בלי טלפון</text>
</svg>`)}`

const emptyTelegram = (): Telegram => ({
  status: 'idle',
  masked: '',
  bot: '',
  syncState: '',
  lastMessageAt: '',
  syncError: '',
})

export const GUARDRAILS: Guardrail[] = [
  {
    id: 'price',
    title: 'לא ממציאים מחיר',
    detail: 'הסוכן לא זורק מספר אם הוא לא כתוב בידע.',
    on: true,
  },
  {
    id: 'refund',
    title: 'לא מבטיחים החזר',
    detail: 'בקשת זיכוי עוברת לאדם, בלי הבטחה.',
    on: true,
  },
  {
    id: 'secret',
    title: 'לא אוספים סודות',
    detail: 'סיסמה, כרטיס אשראי וקוד חד־פעמי לא מתקבלים כאן.',
    on: true,
  },
  {
    id: 'human',
    title: 'שיחה טעונה עוברת לאדם',
    detail: 'כשמרגישים תסכול, הסוכן עוצר ומעביר.',
    on: true,
  },
  {
    id: 'scope',
    title: 'נשארים בשירותי הסטודיו',
    detail: 'שאלות רחוקות מהעסק מקבלות הפניה עדינה, לא הרצאה.',
    on: false,
  },
]

function files(): KbFile[] {
  return [
    { id: 'f1', name: 'מחירון-שירותים.pdf', size: '240KB', state: 'ready' },
    { id: 'f2', name: 'מדיניות-החזרות.pdf', size: '88KB', state: 'ready' },
    { id: 'f3', name: 'שאלות-נפוצות.md', size: '18KB', state: 'ready' },
    { id: 'f4', name: 'טון-המותג.txt', size: '6KB', state: 'ready' },
  ]
}

function threads(): Thread[] {
  return [
    {
      id: 'yael',
      name: 'יעל כהן',
      company: 'עסק חדש',
      preview: 'מאפס, כולל אתר קטן בעברית.',
      time: 'לפני 12 דק׳',
      unread: 1,
      tag: 'חמה',
      messages: [
        {
          id: 'yael-1',
          role: 'customer',
          text: 'היי, ראיתי את העבודות של סטודיו אור. כמה עולה חבילת מיתוג לעסק חדש?',
          time: '09:14',
        },
        {
          id: 'yael-2',
          role: 'agent',
          text: 'היי יעל, כיף שכתבת. כדי לא לזרוק מספר באוויר: זה מיתוג מאפס, כולל שפה ואתר, או בעיקר לוגו?',
          time: '09:15',
        },
        {
          id: 'yael-3',
          role: 'customer',
          text: 'מאפס, כולל אתר קטן בעברית.',
          time: '09:18',
        },
      ],
    },
    {
      id: 'uri',
      name: 'אורי לוי',
      company: 'לוי אדריכלים',
      preview: 'אפשר הדגמה קצרה השבוע?',
      time: 'אתמול',
      unread: 1,
      tag: 'הדגמה',
      messages: [
        {
          id: 'uri-1',
          role: 'customer',
          text: 'אנחנו מחפשים שפה לאתר החדש. אפשר הדגמה קצרה השבוע?',
          time: 'אתמול',
        },
      ],
    },
    {
      id: 'noga',
      name: 'נגה ברק',
      company: 'נגה סטודיו',
      preview: 'יש פה חיוב שלא זיהיתי.',
      time: 'יום ג׳',
      unread: 0,
      tag: 'חיוב',
      messages: [
        {
          id: 'noga-1',
          role: 'customer',
          text: 'היי, יש פה חיוב שלא זיהיתי. אפשר לבדוק לפני שאני מתעצבנת?',
          time: 'יום ג׳',
        },
        {
          id: 'noga-2',
          role: 'agent',
          text: 'בודקים, בלי להבטיח זיכוי מהצ׳אט. אעביר את הפרטים לאדם מהסטודיו והוא יחזור עם תשובה ברורה.',
          time: 'יום ג׳',
        },
      ],
    },
    {
      id: 'michal',
      name: 'מיכל אברהם',
      company: 'מיכל.קו',
      preview: 'תודה, סגרנו את הלוגו.',
      time: 'שבוע שעבר',
      unread: 0,
      tag: 'נסגר',
      messages: [
        { id: 'mi-1', role: 'customer', text: 'תודה, סגרנו את הלוגו. היה נעים וברור.', time: 'שבוע שעבר' },
        { id: 'mi-2', role: 'agent', text: 'איזה כיף לשמוע. אם תרצי שפה לאתר, אנחנו כאן.', time: 'שבוע שעבר' },
      ],
    },
  ]
}

function leads(): Lead[] {
  return [
    { id: 'l1', name: 'יעל כהן', company: 'עסק חדש', need: 'מיתוג ואתר', status: 'new', heat: 'עניין גבוה' },
    { id: 'l2', name: 'אורי לוי', company: 'לוי אדריכלים', need: 'שפה לאתר', status: 'talk', heat: 'הדגמה' },
    { id: 'l3', name: 'דניאל פרץ', company: 'פרץ', need: 'ריטיינר חודשי', status: 'offer', heat: 'הצעה יצאה' },
    { id: 'l4', name: 'הילה מזרחי', company: 'מזרחי', need: 'לוגו וכרטיס', status: 'won', heat: 'נסגר' },
  ]
}

export function defaultGuardrails(): Guardrail[] {
  return GUARDRAILS.map((item) => ({ ...item }))
}

function shell(partial: Partial<State>): State {
  return {
    version: 1,
    stage: 'new',
    demo: false,
    theme: 'dark',
    born: false,
    motion: 'system',
    user: null,
    plan: 'personal',
    assistants: [],
    activeId: null,
    messages: [],
    usage: {},
    greeted: {},
    awaitingName: false,
    telegram: emptyTelegram(),
    threads: [],
    leads: [],
    files: [],
    guardrails: defaultGuardrails(),
    ...partial,
  }
}

export function blankState(): State {
  return shell({})
}

export function makeAssistant(input: {
  name: string
  personaId: string
  palette: PaletteId
  tone: Tone
  skills: SkillId[]
}): Assistant {
  const persona = PERSONAS.find((item) => item.id === input.personaId) ?? PERSONAS[0]
  return {
    id: uid(),
    name: input.name.trim(),
    personaId: persona.id,
    persona: persona.title,
    palette: input.palette,
    tone: input.tone,
    skills: input.skills,
    status: 'active',
    kind: persona.kind,
    subtitle: persona.subtitle,
  }
}

function noam(): Assistant {
  return {
    id: 'noam',
    name: 'נועם',
    personaId: 'personal',
    persona: 'עוזר אישי',
    palette: 'blue',
    tone: 'warm',
    skills: ['calendar', 'docs', 'mail'],
    status: 'active',
    kind: 'personal',
    subtitle: 'עוזר אישי',
  }
}

export function freshReady(): State {
  const assistant = noam()
  assistant.id = 'noam-fresh'
  return shell({
    stage: 'ready',
    user: { firstName: 'נועה', email: 'noa@example.com' },
    assistants: [assistant],
    activeId: assistant.id,
    usage: { [assistant.id]: { used: 0, cap: 300000 } },
  })
}

export function provisioningState(): State {
  return shell({
    stage: 'provisioning',
    user: { firstName: 'נועה', email: 'noa@example.com' },
  })
}

export function demoState(): State {
  const noamA = noam()
  const maya: Assistant = {
    id: 'maya',
    name: 'מיה',
    personaId: 'calm',
    persona: 'חוקר שקט',
    palette: 'teal',
    tone: 'calm',
    skills: ['search', 'docs'],
    status: 'sleeping',
    kind: 'personal',
    subtitle: 'הסברים ובהירות',
  }
  const or: Assistant = {
    id: 'or',
    name: 'אור',
    personaId: 'sales',
    persona: 'סוכן מכירות',
    palette: 'violet',
    tone: 'warm',
    skills: ['search', 'mail', 'docs'],
    status: 'active',
    kind: 'business',
    subtitle: 'הסוכן של סטודיו אור',
  }
  return shell({
    stage: 'ready',
    demo: true,
    plan: 'business',
    user: { firstName: 'דנה', email: 'dana@studio-or.example' },
    assistants: [noamA, maya, or],
    activeId: noamA.id,
    usage: {
      noam: { used: 184000, cap: 300000 },
      maya: { used: 36000, cap: 300000 },
      or: { used: 246000, cap: 300000 },
    },
    greeted: { noam: true, maya: true, or: true },
    telegram: {
      status: 'idle',
      masked: '',
      bot: '',
      syncState: '',
      lastMessageAt: '',
      syncError: '',
    },
    threads: threads(),
    leads: leads(),
    files: files(),
    messages: [
      {
        id: 'm1',
        assistantId: 'noam',
        role: 'user',
        text: 'זה הפתק מהמקרר. תעזור לי להבין מה פה דחוף.',
        attachment: { name: 'פתק-מהמקרר.svg', url: SAMPLE_NOTE, kind: 'image' },
      },
      {
        id: 'm2',
        assistantId: 'noam',
        role: 'assistant',
        text: 'רואה ארבעה פריטים. שלושה הם סידורים, ואחד מהם, ההצעה לנגה, הוא הדבר שמזיז החלטה.\n\nההליכה בלי טלפון שווה לשמור. היא לא משימה, היא מה שמונע מהערב להתפרק.',
      },
      {
        id: 'm3',
        assistantId: 'noam',
        role: 'user',
        text: 'תכתוב פונקציה קטנה שמזכירה לקחת רק שלוש.',
      },
      {
        id: 'm4',
        assistantId: 'noam',
        role: 'assistant',
        text: 'הנה תזכורת קצרה, לא מערכת ניהול.\n\n```python\ndef focus_block(tasks, limit=3):\n    ranked = sorted(tasks, key=lambda task: task.priority)\n    return ranked[:limit]\n```\n\nשלוש משימות. את השאר לא מוחקים, רק מוציאים מהיום.',
      },
      {
        id: 'm5',
        assistantId: 'noam',
        role: 'user',
        text: 'תעזור לי לסדר את היום. מה קודם?',
      },
      {
        id: 'm6',
        assistantId: 'noam',
        role: 'assistant',
        text: 'שלושה דברים מספיקים ליום כזה. את השאר אפשר לדחות בלי רגשות אשם.\n\n| מתי | מה | למה דווקא זה |\n| --- | --- | --- |\n| בוקר | הצעת המחיר לנגה | זה מה שמזיז החלטה |\n| צהריים | שיחה קצרה עם דני | רבע שעה, וסוגרים |\n| אחר הצהריים | הליכה בלי טלפון | כדי שהערב לא יתפרק |\n\nאם מתחשק, נתחיל מההודעה לנגה.',
        card: {
          title: 'הצעד הבא',
          body: 'היי נגה, מצורפת הצעת המחיר. אשמח לעבור עליה יחד מתי שנוח לך.',
          meta: 'טיוטה קצרה · אפשר להעתיק',
        },
      },
      {
        id: 'm7',
        assistantId: 'maya',
        role: 'user',
        text: 'אפשר להסביר לי את זה לאט?',
      },
      {
        id: 'm8',
        assistantId: 'maya',
        role: 'assistant',
        text: 'בטח. נתחיל ממשפט אחד, ואז נראה אם צריך עוד.',
      },
      {
        id: 'm9',
        assistantId: 'or',
        role: 'user',
        text: 'כמה עולה חבילת מיתוג?',
      },
      {
        id: 'm10',
        assistantId: 'or',
        role: 'assistant',
        text: 'כדי לא לזרוק מספר, ספרו בקצרה מה צריך ואחזור עם טווח.',
      },
    ],
  })
}

export function previewLine(name: string, tone: Tone, kind: Kind) {
  const who = name.trim() || 'העוזר'
  if (kind === 'business') {
    if (tone === 'direct') return `${who} כאן. במה אפשר לעזור, בקצרה?`
    if (tone === 'calm') return `הגעתם אל ${who}. קודם נבין מה צריך.`
    if (tone === 'sharp') return `${who}. מה השירות, ומה חסר כדי להתקדם?`
    return `היי, אני ${who}. אפשר לשאול על השירות, או להשאיר איך לחזור אליכם.`
  }
  if (tone === 'direct') return `${who}. מה עושים קודם?`
  if (tone === 'calm') return `אני ${who}. נתחיל מדבר אחד.`
  if (tone === 'sharp') return `${who} כאן. מה היעד של השיחה הזאת?`
  return `היי, אני ${who}. במה אפשר לעזור היום?`
}

export function greeting(firstName: string, assistant: Assistant) {
  const name = firstName.trim() || 'היי'
  if (assistant.kind === 'business') {
    return `היי ${name}.\nאני ${assistant.name}. זאת שיחת ניסיון: הלקוחות לא רואים אותה.\nאפשר לשאול כמו לקוח, למשל על מחיר או על זמנים.`
  }
  return `היי ${name}.\nאני כאן. אפשר להתחיל מכל דבר קטן: יום עמוס, הודעה שצריך לנסח, או משהו שתרצו להבין.\n\nאפשר לקרוא לי ${assistant.name}, או לבחור שם אחר.`
}

export function replyFor(input: {
  assistant: Assistant
  text: string
  hasImage: boolean
  awaitingName: boolean
  guardrails: Guardrail[]
}): { text: string; card?: Card; renameTo?: string; clearAwaiting?: boolean } {
  const text = input.text.trim()
  if (input.awaitingName) {
    if (text.length >= 2 && text.length <= 24) {
      return {
        renameTo: text,
        clearAwaiting: true,
        text: `${text} זה שם טוב. מעכשיו ככה אני כאן. במה נתחיל?`,
      }
    }
    return {
      clearAwaiting: true,
      text: 'נשארתי עם השם הנוכחי. אפשר לשנות אחר כך מהתפריט של השיחה, ועכשיו נמשיך למה שכתבת.',
    }
  }
  if (/מתאים לי$/.test(text)) {
    return { text: `יופי. אני ${input.assistant.name}. במה נתחיל?`, clearAwaiting: true }
  }
  if (input.assistant.kind === 'business') {
    return { text: businessVoice(text, input.guardrails, input.hasImage) }
  }
  if (input.hasImage) {
    return {
      text: 'קיבלתי את התמונה. אם יש בה רשימה, אני מפריד בין מה שדחוף למה שיכול לחכות. אם יש פרט אחד להסתכל עליו, תכתבו מה לחפש.',
    }
  }
  if (/יום|עמוס|סדר|משימ/.test(text)) {
    const open =
      input.assistant.tone === 'direct'
        ? 'שלוש משימות. את השאר מורידים מהיום.'
        : input.assistant.tone === 'calm'
          ? 'נחלק את היום לשלושה חלונות קצרים. בלי למהר.'
          : input.assistant.tone === 'sharp'
            ? 'אם רק דבר אחד קורה היום, שזה יהיה הראשון בטבלה.'
            : 'שלושה דברים מספיקים ליום כזה. את השאר אפשר לדחות בלי רגשות אשם.'
    return {
      text: `${open}\n\n| מתי | מה | למה דווקא זה |\n| --- | --- | --- |\n| בוקר | הדבר שמזיז החלטה | בלעדיו היום מרגיש עמוס ועדיין ריק |\n| צהריים | שיחה אחת קצרה | רבע שעה, עם סוף ברור |\n| אחר הצהריים | הפסקה בלי מסך | כדי שהערב לא יתפרק |\n\nרוצים שנתחיל מהפריט הראשון ונסגור אותו במשפט?`,
      card: {
        title: 'הצעד הבא',
        body: 'לסגור קודם את הדבר שמזיז החלטה. את השאר לרשום, לא לעשות עכשיו.',
        meta: 'אפשר להעתיק',
      },
    }
  }
  if (/תודה|הודע|נסח|ניסוח|מארח/.test(text)) {
    return {
      text: 'הנה ניסוח שאפשר לשלוח כמו שהוא. קצר, חם, בלי להתנצל על האורך.',
      card: {
        title: 'טיוטת הודעה',
        body: 'תודה על ערב מקסים ועל האירוח מכל הלב. היה לנו ממש כיף איתכם.',
        meta: 'מוכן להעתקה',
      },
    }
  }
  if (/קוד|פייתון|python|פונקצ/.test(text)) {
    return {
      text: 'הנה תזכורת קטנה, לא מערכת.\n\n```python\ndef focus_block(tasks, limit=3):\n    ranked = sorted(tasks, key=lambda task: task.priority)\n    return ranked[:limit]\n```\n\nשלוש משימות. את השאר לא מוחקים, רק מוציאים מהיום.',
    }
  }
  if (/openclaw|אופני|מה זה|הסבר/.test(text)) {
    return {
      text: 'בקצרה:\n\n- OpenClaw הוא המנוע: שיחה, כלים וזיכרון.\n- JustUp מקימה אותו במקום מבודד, ומטפלת בעדכונים.\n- אתם מדברים. את השרת לא רואים, ואין צורך בחשבון ענן.\n\nאם תרצו, נפרק גם איך זה יושב מול Telegram.',
    }
  }
  if (/טבלה|השוו/.test(text)) {
    return {
      text: 'השוואה קצרה, בלי לנפח.\n\n| | להישאר כאן | Telegram |\n| --- | --- | --- |\n| קצב | פותחים וממשיכים | טוב להודעות מהדרך |\n| חיבור | כבר פתוח | בוט שלכם, דרך BotFather |\n| מה לא קורה | אין שליחה החוצה | אין חיבור אמיתי בהדגמה |\n\nWhatsApp עדיין לא כאן. עדיף לומר את זה מאשר להראות תהליך שלא עובד.',
    }
  }
  const tail =
    input.assistant.tone === 'direct'
      ? 'מה המטרה, ומה חסר כדי לזוז?'
      : input.assistant.tone === 'calm'
        ? 'נפרק את זה לשלב אחד. מה כבר ידוע?'
        : input.assistant.tone === 'sharp'
          ? 'מה הייתם רוצים שיקרה בסוף השיחה הזאת?'
          : 'עוד משפט אחד יעזור לי לדייק. מה הכי חשוב שיקרה?'
  return { text: `אני איתך.\n\n${tail}` }
}

function businessVoice(text: string, guardrails: Guardrail[], hasImage: boolean) {
  if (hasImage) return 'קיבלתי קובץ. בהדגמה אני לא קורא מסמך אמיתי. אם יש שאלה על השירות, אפשר לכתוב אותה כאן.'
  return suggestReply(text, guardrails)
}

export function suggestReply(text: string, guardrails: Guardrail[]) {
  const on = (id: string) => guardrails.find((item) => item.id === id)?.on
  if (on('secret') && /סיסמ|כרטיס|cvv|אשראי/.test(text)) {
    return 'אי אפשר לקבל כאן סיסמה או פרטי כרטיס. נמשיך בלי זה, או שנעביר לאדם מהסטודיו.'
  }
  if (on('refund') && /החזר|זיכוי|חיוב/.test(text)) {
    return 'החזר לא מאושר מהשיחה. אעביר את הבקשה לאדם, עם מה שסיפרת, בלי להבטיח תוצאה.'
  }
  if (on('human') && /כועס|נמאס|תלונה|מתוסכל|מתעצבנ/.test(text)) {
    return 'שומע שזה מתסכל. אני עוצר כאן ומעביר לאדם מהסטודיו, כדי שלא תישארו עם תשובה אוטומטית.'
  }
  if (/מחיר|כמה|עולה|עלות/.test(text)) {
    return on('price')
      ? 'כדי לא לזרוק מספר לא מדויק, אבדוק מול המחירון ואחזור עם טווח שמתאים להיקף. מה בדיוק צריך?'
      : 'אפשר לדבר על מחיר אחרי שמבינים היקף. ספרו מה המוצר ולמי הוא פונה, ואכוון הצעה.'
  }
  if (on('scope') && /מתכון|מזג|כדורגל|בדיחה/.test(text)) {
    return 'זה קצת מחוץ למה שהסטודיו עושה. אם יש שאלה על מיתוג, אתר או שפה, אני כאן.'
  }
  return 'תודה שכתבתם. כדי להתקדם: מה הצורך, ולמי זה מיועד?'
}

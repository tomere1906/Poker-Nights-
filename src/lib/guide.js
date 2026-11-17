// "מדריך": step-by-step guides with screenshots (public/guide/). The pictures
// never show real names, amounts, phone numbers or Bit links: those are blurred,
// and the QR code is a demo one.
// spot: the place to tap, in % of the picture (x, y = its center; w, h = its size).

export const BIT_QR_GUIDE = {
  title: 'איך מוצאים את קישור הביט האישי',
  steps: [
    {
      image: 'guide/bit-1.jpg',
      title: 'פותחים את ביט ולוחצים על ״עוד״',
      text: 'הכפתור עם שלוש הנקודות, ליד ״הוספה״.',
      spot: { x: 15.5, y: 32, w: 22, h: 11 },
    },
    {
      image: 'guide/bit-2.jpg',
      title: 'בוחרים ״קוד ה־QR הקבוע שלי לקבלת כסף״',
      text: 'האפשרות האחרונה ברשימה.',
      spot: { x: 58.5, y: 91.6, w: 74, h: 6 },
    },
    {
      image: 'guide/bit-3.jpg',
      title: 'מצלמים מסך של הקוד',
      text: 'חוזרים לכאן, לוחצים ״📷 בחר צילום מסך של קוד ה־QR בביט״ ובוחרים את הצילום. הקישור נקרא בטלפון שלך, והתמונה לא נשלחת לשום מקום.',
      spot: { x: 50, y: 69.8, w: 40, h: 19.5 },
    },
  ],
};

// "📖 איך משתמשים": one guide per topic, in the order of a night. Opened from
// the start screen (the list) and from the "?" on each screen (its topic).
export const GUIDES = [
  {
    id: 'seats',
    title: 'הושבה וכניסות',
    summary: 'מוסיפים שחקנים, קונים כניסה חוזרת, מתקנים טעות',
    steps: [
      {
        image: 'guide/seats-1.jpg',
        title: 'מוסיפים שחקן',
        text: 'לוחצים ״+ שחקן״. לפני שהמשחק התחיל אפשר גם ללחוץ ישר על כיסא פנוי.',
        spot: { x: 15.5, y: 94.5, w: 27, h: 9 },
      },
      {
        image: 'guide/seats-2.jpg',
        title: 'בוחרים איפה הוא יושב',
        text: 'לוחצים על אחד הפלוסים מסביב לשולחן.',
        spot: { x: 72, y: 23.7, w: 16, h: 8 },
      },
      {
        image: 'guide/seats-3.jpg',
        title: 'מי מצטרף?',
        text: 'מי שהצטרף בהזמנה מופיע כאן ברשימה. אפשר גם להוסיף אורח: שם וצבע, ואז ״המשך לקנייה ראשונה״.',
        spot: { x: 50, y: 69.9, w: 94, h: 8.5 },
      },
      {
        image: 'guide/seats-4.jpg',
        title: 'הקנייה הראשונה',
        text: 'בוחרים סכום (או ״סכום אחר״) ולוחצים ״הוסף שחקן״.',
        spot: { x: 50, y: 76.5, w: 95, h: 8.5 },
      },
      {
        image: 'guide/seats-1.jpg',
        title: 'קנייה חוזרת',
        text: 'לוחצים על שחקן בשולחן כדי לפתוח את הכרטיס שלו.',
        spot: { x: 85.8, y: 34, w: 22, h: 14 },
      },
      {
        image: 'guide/seats-5.jpg',
        title: 'מוסיפים כניסה',
        text: 'לוחצים על סכום, והכניסה נרשמת מיד. ״3 קניות ▾״ מראה מתי נכנסה כל אחת.',
        spot: { x: 50, y: 69, w: 95, h: 9 },
      },
      {
        image: 'guide/seats-5.jpg',
        title: 'טעות? מבטלים',
        text: '״בטל קנייה אחרונה״ מוחק את הכניסה האחרונה. כדי להחליף מקומות, גוררים שחקן לכיסא אחר.',
        spot: { x: 72.9, y: 92.9, w: 48, h: 10.5 },
      },
    ],
  },
  {
    id: 'settle',
    title: 'מי מעביר למי',
    summary: 'עיגול, מי לא כאן, קריאת ההעברות וסגירת השולחן',
    steps: [
      {
        image: 'guide/settle-1.jpg',
        title: 'מעגלים את הסכומים',
        text: 'בוחרים לאיזה סכום לעגל (למשל 10 ₪), והרשימה מתעדכנת מיד. רק מנהל השולחן משנה.',
        spot: { x: 50, y: 25.4, w: 93, h: 8.5 },
      },
      {
        image: 'guide/settle-1.jpg',
        title: 'מי לא כאן?',
        text: 'מסמנים מי כבר הלך. מזומן עובר רק למי שנמצא, ומי שהלך מקבל העברה.',
        spot: { x: 50, y: 41.8, w: 95, h: 18 },
      },
      {
        image: 'guide/settle-2.jpg',
        title: 'קוראים את השורות',
        text: 'בכל שורה: מי מעביר (מימין), למי (משמאל) וכמה. אם חלק שולם במזומן, כתוב כמה במזומן וכמה בהעברה.',
        spot: { x: 50, y: 43.3, w: 95, h: 9.5 },
      },
      {
        image: 'guide/settle-2.jpg',
        title: 'סוגרים את השולחן',
        text: 'רק מנהל השולחן לוחץ ״סגור את השולחן״ (פעמיים). התוצאות נשמרות, וכולם רואים מי מעביר למי.',
        spot: { x: 50, y: 94.6, w: 96, h: 9 },
      },
    ],
  },
];

export function guideById(id) {
  return GUIDES.find((g) => g.id === id) ?? null;
}

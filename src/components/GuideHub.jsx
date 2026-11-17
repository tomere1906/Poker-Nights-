import { useState } from 'react';
import { GUIDES, guideById } from '../lib/guide.js';
import BottomSheet from './BottomSheet.jsx';
import Guide from './Guide.jsx';

// "📖 איך משתמשים": the list of guides, and the guide picked from it. start:
// a guide id to open straight away (the "?" on a screen), or null for the list.
function GuideFlow({ start, onClose }) {
  const [open, setOpen] = useState(start);
  const guide = guideById(open);

  if (guide) {
    const at = GUIDES.indexOf(guide);
    const following = GUIDES[at + 1];
    return (
      <Guide
        key={guide.id}
        guide={guide}
        onClose={onClose}
        onHub={() => setOpen(null)}
        next={following ? { title: following.title, onGo: () => setOpen(following.id) } : null}
      />
    );
  }

  return (
    <BottomSheet onClose={onClose} title={<h2 className="text-lg font-extrabold">📖 איך משתמשים</h2>}>
      <p className="mb-3 text-sm text-slate-400">כל נושא הוא כמה צעדים קצרים עם צילום מסך. אפשר לפתוח גם מהכפתור ״?״ בכל מסך.</p>
      <ol className="space-y-2 pb-4">
        {GUIDES.map((g, i) => (
          <li key={g.id}>
            <button
              type="button"
              onClick={() => setOpen(g.id)}
              className="flex w-full items-center gap-3 rounded-2xl bg-slate-800 px-4 py-3 text-start active:scale-[0.98]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-950/60 font-extrabold text-amber-200">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{g.title}</span>
                <span className="block text-sm text-slate-400">{g.summary}</span>
              </span>
              <span className="text-slate-500">←</span>
            </button>
          </li>
        ))}
      </ol>
    </BottomSheet>
  );
}

// The start screen's "📖 איך משתמשים" button: opens the list of guides.
export function GuideHubButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 rounded-full bg-sky-400/15 px-5 py-2.5 font-bold text-sky-100 ring-1 ring-sky-300/30 active:scale-[0.98]"
      >
        📖 איך משתמשים באפליקציה
      </button>
      {open && <GuideFlow start={null} onClose={() => setOpen(false)} />}
    </>
  );
}

// The "?" on a screen: opens the guide for that screen (topic: a guide id),
// or the list when there's no guide for it yet.
export function GuideHelpButton({ topic, className }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="מדריך למסך הזה" className={className}>
        ?
      </button>
      {open && <GuideFlow start={guideById(topic) ? topic : null} onClose={() => setOpen(false)} />}
    </>
  );
}

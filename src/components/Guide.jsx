import { useLayoutEffect, useRef, useState } from 'react';
import BottomSheet from './BottomSheet.jsx';

// A step-by-step guide (see src/lib/guide.js): a screenshot with the place to
// tap marked, a short title and text, "הבא" / "הקודם" and dots for progress.
// onHub: "כל המדריכים" (back to the list); next: { title, onGo }, offered on
// the last step (the next guide in the list).
export default function Guide({ guide, onClose, onHub = null, next = null }) {
  const [index, setIndex] = useState(0);
  const step = guide.steps[index];
  const last = index === guide.steps.length - 1;
  const { x, y, w, h } = step.spot;

  // The screenshot fills the sheet's width (big enough to read) and the view
  // slides to keep the place to tap in the middle of a window about half the
  // screen high. ratio: the picture's height / width (phone screenshots ~2.2).
  const box = useRef(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [ratio, setRatio] = useState(2.16);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const imageHeight = boxWidth * ratio;
  // step.fit: the window is exactly the marked part of a tall page (plus a
  // small margin), so no section is shown cut in half above or below it.
  const fitted = step.fit ? Math.max(160, ((h + 1.2) / 100) * imageHeight) : 0;
  const boxHeight = Math.round(
    step.fit && fitted <= window.innerHeight * 0.62 ? fitted : Math.min(window.innerHeight * 0.52, boxWidth * 1.3)
  ) || 360;
  const top = Math.min(0, Math.max(boxHeight - imageHeight, boxHeight / 2 - (y / 100) * imageHeight));

  return (
    <BottomSheet onClose={onClose} title={<h2 className="text-lg font-extrabold">📖 {guide.title}</h2>}>
      <div className="space-y-4 pb-4">
        <div ref={box} className="relative w-full overflow-hidden rounded-3xl ring-1 ring-white/10" style={{ height: boxHeight }}>
          <div className="absolute inset-x-0 transition-[top] duration-300 ease-out" style={{ top }}>
            <img
              src={`${import.meta.env.BASE_URL}${step.image}`}
              alt={step.title}
              onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)}
              className="block w-full"
            />
            <span
              aria-hidden
              className="absolute animate-pulse rounded-2xl ring-4 ring-amber-300 shadow-[0_0_24px_rgba(252,211,77,0.7)]"
              style={{ left: `${x - w / 2}%`, top: `${y - h / 2}%`, width: `${w}%`, height: `${h}%` }}
            />
          </div>
        </div>
        <div>
          <p className="text-sm font-bold text-amber-200">
            שלב {index + 1} מתוך {guide.steps.length}
          </p>
          <h3 className="text-xl font-extrabold">{step.title}</h3>
          <p className="mt-1 text-slate-300">{step.text}</p>
        </div>
        <div className="flex justify-center gap-2" aria-hidden>
          {guide.steps.map((s, i) => (
            <span key={i} className={`h-2 rounded-full transition-all ${i === index ? 'w-6 bg-amber-300' : 'w-2 bg-white/20'}`} />
          ))}
        </div>
        <div className="flex gap-2">
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex(index - 1)}
              className="flex-1 rounded-2xl bg-slate-800 py-3.5 font-bold text-slate-200 active:scale-[0.98]"
            >
              → הקודם
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? onClose() : setIndex(index + 1))}
            className="flex-[2] rounded-2xl bg-emerald-400 py-3.5 font-extrabold text-slate-900 active:scale-[0.98]"
          >
            {last ? 'הבנתי ✓' : 'הבא ←'}
          </button>
        </div>
        {last && next && (
          <button
            type="button"
            onClick={next.onGo}
            className="w-full rounded-2xl bg-sky-400/15 py-3 font-bold text-sky-100 active:scale-[0.98]"
          >
            המדריך הבא: {next.title} ←
          </button>
        )}
        {onHub && (
          <button type="button" onClick={onHub} className="w-full py-2 text-sm font-bold text-slate-400 underline underline-offset-4">
            → כל המדריכים
          </button>
        )}
      </div>
    </BottomSheet>
  );
}

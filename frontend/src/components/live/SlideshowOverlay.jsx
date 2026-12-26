import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import SlideStage from './SlideStage.jsx';
import { LAYOUT_LABEL, slideTransitionVariants } from './slideUtils.js';

const DESIGN_W = 960;
const DESIGN_H = 540;

/**
 * Slideshow interaktif (overlay fullscreen) untuk Live Preview PPTX.
 * - Transisi antar slide memakai Framer Motion sesuai `slide.transition`.
 * - Elemen masuk berurutan sesuai `slide.animation` (stagger).
 * - Navigasi: ArrowRight / Space (berikutnya), ArrowLeft (sebelumnya),
 *   Home / End (lompat), Escape (keluar).
 */
export default function SlideshowOverlay({
  slides = [],
  startIndex = 0,
  accent = '#A25524',
  eyebrow = '',
  onClose,
}) {
  const total = slides.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(0, startIndex), Math.max(0, total - 1)));
  const [scale, setScale] = useState(1);
  const wrapRef = useRef(null);

  const go = useCallback((delta) => {
    setIndex((prev) => Math.min(Math.max(0, total - 1), Math.max(0, prev + delta)));
  }, [total]);

  useEffect(() => {
    const measure = () => {
      const element = wrapRef.current;
      if (!element) return;
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      setScale(Math.max(0.18, Math.min((width - 24) / DESIGN_W, (height - 24) / DESIGN_H)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    const handleKey = (event) => {
      const key = event.key;
      if (key === 'Escape') {
        event.preventDefault();
        onClose?.();
        return;
      }
      if (key === 'ArrowRight' || key === ' ' || key === 'Spacebar' || key === 'PageDown') {
        event.preventDefault();
        go(1);
        return;
      }
      if (key === 'ArrowLeft' || key === 'PageUp') {
        event.preventDefault();
        go(-1);
        return;
      }
      if (key === 'Home') {
        event.preventDefault();
        setIndex(0);
      } else if (key === 'End') {
        event.preventDefault();
        setIndex(Math.max(0, total - 1));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [go, onClose, total]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  if (!total) return null;
  const slide = slides[index] || {};
  const variant = slideTransitionVariants[slide?.transition] || slideTransitionVariants.fade;

  return (
    <div
      className="fixed inset-0 z-[95] flex flex-col bg-[#042a2a]"
      role="dialog"
      aria-modal="true"
      aria-label="Slideshow pratinjau animasi"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-[0.7rem] text-[#E8C9CF]">
        <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.18em]">
          <span className="live-dot text-[#E8C9CF]" aria-hidden="true" />
          Slideshow · {LAYOUT_LABEL[slide?.layout] || slide?.layout || 'content'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-pill border border-[#1A6161] px-3 py-1 text-[0.7rem] font-medium text-[#E8C9CF] transition hover:border-[#E8C9CF] hover:text-white"
        >
          Keluar (Esc)
        </button>
      </div>

      <div ref={wrapRef} className="flex min-h-0 flex-1 items-center justify-center px-3 pb-2">
        <div className="relative" style={{ width: DESIGN_W * scale, height: DESIGN_H * scale }}>
          <AnimatePresence initial={false} mode="wait">
            <motion.div
              key={slide?.id || index}
              variants={variant}
              initial="initial"
              animate="animate"
              exit="exit"
              className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-[18px] shadow-2xl"
              style={{ width: DESIGN_W, height: DESIGN_H, transform: `scale(${scale})` }}
            >
              <SlideStage slide={slide} accent={accent} eyebrow={eyebrow} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="flex items-center justify-center gap-3 pb-4 text-[#E8C9CF]">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0}
          className="rounded-pill border border-[#1A6161] px-3 py-1 text-[0.72rem] font-medium transition hover:border-[#E8C9CF] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
        >
          ← Sebelumnya
        </button>
        <span className="min-w-[4.2rem] text-center text-[0.78rem] font-semibold tabular-nums">
          {index + 1} / {total}
        </span>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={index >= total - 1}
          className="rounded-pill border border-[#1A6161] px-3 py-1 text-[0.72rem] font-medium transition hover:border-[#E8C9CF] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
        >
          Berikutnya →
        </button>
        <span className="ml-2 hidden text-[0.66rem] text-[#8fb3b3] sm:inline">
          Space / → lanjut · ← kembali · Esc keluar
        </span>
      </div>
    </div>
  );
}

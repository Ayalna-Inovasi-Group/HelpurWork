import { useCallback, useEffect, useRef, useState } from 'react';
import EditableBlock from './EditableBlock.jsx';
import SlideshowOverlay from './SlideshowOverlay.jsx';
import { Divider, ToolButton, ToolColor, ToolFontSelect, ToolSelect, Toolbar } from './EditorControls.jsx';
import {
  FONT_SIZES,
  applyStyle,
  execCommand,
  hasRangeIn,
  htmlToPlain,
} from './editorUtils.js';
import {
  ANIMATION_LABEL,
  LAYOUT_LABEL,
  SLIDE_ANIMATIONS,
  SLIDE_LAYOUTS,
  SLIDE_TRANSITIONS,
  TRANSITION_LABEL,
  defaultAnimation,
  defaultLayout,
  defaultTransition,
} from './slideUtils.js';

const DEFAULT_TITLE = {
  fontFamily: 'Shippori Antique B1',
  fontSize: 28,
  color: '#063737',
  bold: true,
  italic: false,
  underline: false,
  align: 'left',
};
const DEFAULT_BODY = {
  fontFamily: 'Lexend',
  fontSize: 16,
  color: '#063737',
  bold: false,
  italic: false,
  underline: false,
  align: 'left',
};
const DESIGN_W = 960;
const DESIGN_H = 540;

function normalizeStyles(slide) {
  return {
    bgColor: slide?.styles?.bgColor || '#f7f5f2',
    titleStyle: { ...DEFAULT_TITLE, ...(slide?.styles?.titleStyle || {}) },
    bodyStyle: { ...DEFAULT_BODY, ...(slide?.styles?.bodyStyle || {}) },
  };
}

function cssFromStyle(style = {}) {
  return {
    fontFamily: style.fontFamily || 'Lexend',
    fontSize: `${style.fontSize || 16}px`,
    color: style.color || '#063737',
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? 'italic' : 'normal',
    textDecoration: style.underline ? 'underline' : 'none',
    textAlign: style.align || 'left',
  };
}

/**
 * Editor Live Preview PPTX (mirip Microsoft PowerPoint).
 * Thumbnail slide + kanvas 16:9; judul & isi setiap slide bisa diklik langsung.
 * Toolbar menyediakan pilihan layout, transisi antar slide, animasi elemen,
 * serta tombol "Mulai Slideshow" untuk pratinjau animasi layar penuh.
 */
export default function PptxLiveEditor({ slides = [], onChange, accent = '#A25524', eyebrow = '' }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [, setTick] = useState(0);
  const activeField = useRef({ index: 0, field: 'content' });
  const activeNode = useRef(null);
  const savedRange = useRef(null);
  const registry = useRef(new Map());
  const stageWrapRef = useRef(null);

  const total = slides.length;
  const index = Math.min(activeIndex, Math.max(0, total - 1));
  const current = slides[index] || null;
  const styles = normalizeStyles(current);
  const fieldKey = activeField.current.field === 'title' ? 'titleStyle' : 'bodyStyle';
  const fieldStyle = styles[fieldKey];
  const layout = current?.layout || defaultLayout(index, slides.length, htmlToPlain(current?.title || '', 80));
  const transition = current?.transition || defaultTransition(layout, index);
  const animation = current?.animation || defaultAnimation(layout);

  useEffect(() => {
    if (activeIndex > total - 1) setActiveIndex(Math.max(0, total - 1));
  }, [total, activeIndex]);

  useEffect(() => {
    const element = stageWrapRef.current;
    if (!element) return undefined;
    const measure = () => {
      const width = element.clientWidth - 24;
      if (width <= 0) return;
      setScale(Math.max(0.35, Math.min(1, Math.round((width / DESIGN_W) * 100) / 100)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [total]);

  useEffect(() => {
    const handleSelection = () => {
      const node = activeNode.current;
      const selection = window.getSelection();
      if (!node || !selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (node.contains(range.commonAncestorContainer)) savedRange.current = range.cloneRange();
    };
    document.addEventListener('selectionchange', handleSelection);
    return () => document.removeEventListener('selectionchange', handleSelection);
  }, []);

  const registerBlock = useCallback((key, api) => {
    if (!current) return;
    registry.current.set(`${current.id}:${key}`, api);
  }, [current]);

  const updateSlide = useCallback((targetIndex, patch) => {
    const next = slides.map((slide, i) => (i === targetIndex ? { ...slide, ...patch } : slide));
    onChange?.(next);
  }, [slides, onChange]);

  const updateField = useCallback((field, value) => {
    updateSlide(index, { [field]: value });
  }, [updateSlide, index]);

  const updateStyle = useCallback((patch) => {
    const field = activeField.current.field === 'title' ? 'titleStyle' : 'bodyStyle';
    const nextStyles = normalizeStyles(current);
    updateSlide(index, {
      styles: { ...nextStyles, [field]: { ...nextStyles[field], ...patch } },
    });
    setTick((value) => value + 1);
  }, [current, index, updateSlide]);

  const restoreSelection = useCallback(() => {
    const node = activeNode.current;
    if (!node) return false;
    node.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (selection?.rangeCount && node.contains(selection.getRangeAt(0).commonAncestorContainer)) return true;
    if (savedRange.current) {
      try {
        selection.removeAllRanges();
        selection.addRange(savedRange.current);
        return true;
      } catch {
        /* range basi */
      }
    }
    return false;
  }, []);

  const commitActive = useCallback(() => {
    if (!current) return;
    const field = activeField.current.field;
    const api = registry.current.get(`${current.id}:${field}`);
    api?.commitFromDom();
  }, [current]);

  const run = useCallback((action) => {
    restoreSelection();
    try {
      try { document.execCommand('styleWithCSS', false, true); } catch { /* opsional */ }
      action();
    } catch {
      /* abaikan */
    }
    commitActive();
  }, [restoreSelection, commitActive]);

  const applyToSelectionOrStyle = useCallback((stylePatch, action) => {
    const node = activeNode.current;
    if (node && hasRangeIn(node)) {
      run(action);
      return;
    }
    updateStyle(stylePatch);
  }, [run, updateStyle]);

  const toggleInline = useCallback((command, styleKey) => {
    const node = activeNode.current;
    if (node && hasRangeIn(node)) {
      run(() => execCommand(command));
      return;
    }
    updateStyle({ [styleKey]: !fieldStyle?.[styleKey] });
  }, [run, updateStyle, fieldStyle]);

  const activate = useCallback((key, node) => {
    activeField.current = { index, field: key };
    activeNode.current = node;
    savedRange.current = null;
    setTick((value) => value + 1);
  }, [index]);

  const addSlide = useCallback(() => {
    const newSlide = {
      id: `slide-${Date.now()}`,
      title: 'New Slide Title',
      content: '<ul><li>First point</li><li>Second point</li></ul>',
      layout: 'content',
      transition: 'slide-left',
      animation: 'rise-up',
      styles: normalizeStyles({}),
    };
    const next = [...slides];
    next.splice(index + 1, 0, newSlide);
    onChange?.(next);
    setActiveIndex(index + 1);
    activeField.current = { index: index + 1, field: 'content' };
    setTick((value) => value + 1);
  }, [slides, index, onChange]);

  const duplicateSlide = useCallback(() => {
    if (!current) return;
    const copy = JSON.parse(JSON.stringify(current));
    copy.id = `slide-${Date.now()}`;
    const next = [...slides];
    next.splice(index + 1, 0, copy);
    onChange?.(next);
    setActiveIndex(index + 1);
    setTick((value) => value + 1);
  }, [current, slides, index, onChange]);

  const deleteSlide = useCallback(() => {
    if (slides.length <= 1) return;
    const next = slides.filter((slide, i) => i !== index);
    onChange?.(next);
    setActiveIndex(Math.max(0, index - 1));
    activeField.current = { index: Math.max(0, index - 1), field: 'content' };
    setTick((value) => value + 1);
  }, [slides, index, onChange]);

  if (!current) {
    return (
      <div className="canvas-dots flex flex-1 items-center justify-center p-8">
        <div className="rounded-card border border-dashed border-line bg-surface px-6 py-8 text-center text-sm text-muted">
          <p>No slides yet.</p>
          <button
            type="button"
            onClick={addSlide}
            className="mt-3 rounded-pill bg-primary px-4 py-2 text-[0.78rem] font-medium text-primaryfg"
          >
            + Add Slide
          </button>
        </div>
      </div>
    );
  }


  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line bg-surface px-3 py-2">
        <Toolbar>
          <ToolButton title="Undo" onClick={() => run(() => execCommand('undo'))}>↶</ToolButton>
          <ToolButton title="Redo" onClick={() => run(() => execCommand('redo'))}>↷</ToolButton>
          <Divider />
          <ToolButton title="Bold" onClick={() => toggleInline('bold', 'bold')}><strong>B</strong></ToolButton>
          <ToolButton title="Italic" onClick={() => toggleInline('italic', 'italic')}><em>I</em></ToolButton>
          <ToolButton title="Underline" onClick={() => toggleInline('underline', 'underline')}><span className="underline">U</span></ToolButton>
          <Divider />
          <ToolFontSelect
            label="Font"
            title="Font family (standard Microsoft PowerPoint / Office fonts)"
            value={fieldStyle?.fontFamily || 'Lexend'}
            onChange={(value) => applyToSelectionOrStyle({ fontFamily: value }, () => applyStyle({ fontFamily: value }))}
          />
          <ToolSelect
            label="Font size"
            title="Font size"
            value={String(fieldStyle?.fontSize || 16)}
            onChange={(value) => {
              const size = Number(value);
              applyToSelectionOrStyle({ fontSize: size }, () => applyStyle({ fontSize: `${size}px` }));
            }}
            options={FONT_SIZES.map((item) => ({ value: String(item), label: `${item}px` }))}
          />
          <ToolColor
            label="Text color"
            value={fieldStyle?.color || '#063737'}
            onChange={(value) => applyToSelectionOrStyle({ color: value }, () => applyStyle({ color: value }))}
          />
          <ToolColor
            label="Slide background"
            icon="▤"
            value={styles.bgColor}
            onChange={(value) => updateSlide(index, { styles: { ...styles, bgColor: value } })}
          />
          <Divider />
          <ToolButton title="Align left" onClick={() => updateStyle({ align: 'left' })}>⯇</ToolButton>
          <ToolButton title="Align center" onClick={() => updateStyle({ align: 'center' })}>≡</ToolButton>
          <ToolButton title="Align right" onClick={() => updateStyle({ align: 'right' })}>⯈</ToolButton>
          <Divider />
          <ToolSelect
            label="Slide layout"
            title="Slide layout (cover / split / cards / kpi / timeline / closing / content)"
            value={layout}
            onChange={(value) => updateSlide(index, { layout: value })}
            options={SLIDE_LAYOUTS}
          />
          <ToolSelect
            label="Slide transition"
            title="Transition between slides during slideshow & .pptx export"
            value={transition}
            onChange={(value) => updateSlide(index, { transition: value })}
            options={SLIDE_TRANSITIONS}
          />
          <ToolSelect
            label="Element animation"
            title="Element entrance animation during slideshow"
            value={animation}
            onChange={(value) => updateSlide(index, { animation: value })}
            options={SLIDE_ANIMATIONS}
          />
          <ToolButton
            title="Start Slideshow (full-screen preview of transitions & animations)"
            onClick={() => {
              commitActive();
              setPlaying(true);
            }}
            keepSelection={false}
          >
            <span className="inline-flex items-center gap-1 font-semibold text-accent">▶ Start Slideshow (Animation Preview)</span>
          </ToolButton>
          <Divider />
          <ToolButton title="Add slide" onClick={addSlide} keepSelection={false}>+ Slide</ToolButton>
          <ToolButton title="Duplicate slide" onClick={duplicateSlide} keepSelection={false}>⧉</ToolButton>
          <ToolButton title="Delete slide" onClick={deleteSlide} disabled={slides.length <= 1} keepSelection={false}>
            <span className="text-danger">Delete</span>
          </ToolButton>
        </Toolbar>
      </div>

      <div className="flex min-h-0 flex-1">

        <aside className="flex w-32 shrink-0 flex-col border-r border-line bg-surface sm:w-44">
          <div className="flex items-center justify-between px-2.5 py-2">
            <span className="text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-muted">{slides.length} slides</span>
            <button
              type="button"
              onClick={addSlide}
              title="Add slide"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[0.8rem] leading-none text-primaryfg transition hover:opacity-90"
            >
              +
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-3">
            {slides.map((slide, i) => {
              const thumb = normalizeStyles(slide);
              const active = i === index;
              const thumbLayout = slide?.layout || defaultLayout(i, slides.length, htmlToPlain(slide?.title || '', 60));
              return (
                <button
                  key={slide.id || i}
                  type="button"
                  onClick={() => {
                    setActiveIndex(i);
                    activeField.current = { index: i, field: 'content' };
                    activeNode.current = null;
                    savedRange.current = null;
                    setTick((value) => value + 1);
                  }}
                  className={[
                    'block w-full rounded-lg border p-1 text-left transition',
                    active ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-accent/60',
                  ].join(' ')}
                >
                  <span className="block px-0.5 pb-1 text-[0.56rem] font-semibold text-muted">
                    Slide {i + 1} · {LAYOUT_LABEL[thumbLayout] || thumbLayout}
                  </span>
                  <span className="block w-full overflow-hidden rounded-md border border-line" style={{ background: thumb.bgColor }}>
                    <span
                      className="block px-1.5 pt-1.5 text-left leading-tight"
                      style={{ color: thumb.titleStyle.color, fontFamily: thumb.titleStyle.fontFamily, fontSize: '9px', fontWeight: 700 }}
                    >
                      {htmlToPlain(slide.title, 40) || 'Judul slide'}
                    </span>
                    <span
                      className="block px-1.5 pb-1.5 pt-1 text-left leading-tight"
                      style={{ color: thumb.bodyStyle.color, fontSize: '7px' }}
                    >
                      {htmlToPlain(slide.content, 64) || 'Slide content'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <div ref={stageWrapRef} className="canvas-dots min-h-0 flex-1 overflow-auto p-3 sm:p-5">
          <div className="mx-auto" style={{ width: DESIGN_W * scale, height: DESIGN_H * scale }}>
            <div
              className="relative overflow-hidden rounded-[14px] shadow-page"
              style={{
                width: DESIGN_W,
                height: DESIGN_H,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                background: styles.bgColor,
              }}
            >
              <div className="flex h-full flex-col px-12 py-10">
                <EditableBlock
                  key={`${current.id}-title`}
                  as="h3"
                  fieldKey="title"
                  html={current.title}
                  className="pptx-title"
                  style={{ ...cssFromStyle(styles.titleStyle), lineHeight: 1.15 }}
                  placeholder="Slide title"
                  ariaLabel="Slide title"
                  onCommit={(value) => updateField('title', value)}
                  onActivate={activate}
                  register={registerBlock}
                />
                <span className="my-4 block h-1 w-16 rounded-full" style={{ background: 'var(--accent)' }} aria-hidden="true" />
                <EditableBlock
                  key={`${current.id}-content`}
                  fieldKey="content"
                  html={current.content}
                  className="pptx-content min-h-0 flex-1 overflow-hidden"
                  style={{ ...cssFromStyle(styles.bodyStyle), lineHeight: 1.55 }}
                  placeholder="Write the slide content…"
                  ariaLabel="Slide content"
                  onCommit={(value) => updateField('content', value)}
                  onActivate={activate}
                  register={registerBlock}
                />
              </div>
              <div className="pointer-events-none absolute bottom-4 right-6 text-[11px] text-[#4A5D5D]">
                {index + 1} / {slides.length}
              </div>
            </div>
          </div>
          <p className="mt-3 text-center text-[0.68rem] text-muted">
            16:9 · Click the slide title/content to edit it. Layout <strong>{LAYOUT_LABEL[layout] || layout}</strong> ·
            Transition <strong>{TRANSITION_LABEL[transition] || transition}</strong> · Animation <strong>{ANIMATION_LABEL[animation] || animation}</strong>.
            Press ▶ Start Slideshow for a full-screen animation preview.
          </p>
        </div>
      </div>

      {playing && (
        <SlideshowOverlay
          slides={slides}
          startIndex={index}
          accent={accent}
          eyebrow={eyebrow}
          onClose={() => setPlaying(false)}
        />
      )}
    </div>
  );
}


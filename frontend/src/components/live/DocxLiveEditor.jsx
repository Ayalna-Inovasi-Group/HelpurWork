import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Divider, ToolButton, ToolColor, ToolFontSelect, ToolSelect, Toolbar } from './EditorControls.jsx';
import {
  FONT_SIZES,
  applyStyle,
  countPlaceholders,
  execCommand,
  getCaretOffset,
  paintPlaceholders,
  setCaretOffset,
} from './editorUtils.js';

const BLOCK_OPTIONS = [
  { value: 'p', label: 'Normal' },
  { value: 'h1', label: 'Heading 1' },
  { value: 'h2', label: 'Heading 2' },
  { value: 'h3', label: 'Heading 3' },
];

/**
 * Editor Live Preview DOCX (mirip Microsoft Word).
 *
 * Konten tidak dikontrol React (contentEditable) supaya kursor tidak melompat
 * saat user mengetik. Setiap perubahan dikirim ke parent dengan HTML terbaru;
 * parent yang melakukan debounce auto-save ke database.
 */
export default function DocxLiveEditor({ html = '', onChange }) {
  const rootRef = useRef(null);
  const lastEmitted = useRef(null);
  const savedRange = useRef(null);
  const markIndex = useRef(-1);
  const [block, setBlock] = useState('p');
  const [font, setFont] = useState('Lexend');
  const [size, setSize] = useState(14);
  const [color, setColor] = useState('#063737');
  const [highlight, setHighlight] = useState('#FEE2E2');
  const placeholderCount = useMemo(() => countPlaceholders(html), [html]);

  const applyHtml = useCallback((next) => {
    const root = rootRef.current;
    if (!root) return;
    root.innerHTML = next || '';
    paintPlaceholders(root);
  }, []);

  useEffect(() => {
    lastEmitted.current = html || '';
    applyHtml(html);
    // Hanya saat mount: konten awal ditulis sekali.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const next = html || '';
    if (next === lastEmitted.current) return;
    lastEmitted.current = next;
    applyHtml(next);
  }, [html, applyHtml]);

  useEffect(() => {
    const handleSelection = () => {
      const root = rootRef.current;
      const selection = window.getSelection();
      if (!root || !selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (root.contains(range.commonAncestorContainer)) savedRange.current = range.cloneRange();
    };
    document.addEventListener('selectionchange', handleSelection);
    return () => document.removeEventListener('selectionchange', handleSelection);
  }, []);

  const sync = useCallback(({ repaint = true } = {}) => {
    const root = rootRef.current;
    if (!root) return;
    if (repaint) {
      const active = document.activeElement;
      const focused = active === root || root.contains(active);
      const offset = focused ? getCaretOffset(root) : null;
      paintPlaceholders(root);
      if (focused && offset != null) {
        setCaretOffset(root, offset);
        const selection = window.getSelection();
        if (selection?.rangeCount) savedRange.current = selection.getRangeAt(0).cloneRange();
      }
    }
    const next = root.innerHTML;
    if (next === lastEmitted.current) return;
    lastEmitted.current = next;
    onChange?.(next);
  }, [onChange]);

  const handleInput = useCallback((event) => {
    if (event?.nativeEvent?.isComposing) return;
    sync({ repaint: true });
  }, [sync]);

  const restoreSelection = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    root.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return;
    if (selection.rangeCount) {
      const current = selection.getRangeAt(0);
      if (root.contains(current.commonAncestorContainer)) return;
    }
    if (savedRange.current) {
      try {
        selection.removeAllRanges();
        selection.addRange(savedRange.current);
      } catch {
        /* range lama tidak valid lagi */
      }
    }
  }, []);

  const run = useCallback((action, repaint = true) => {
    restoreSelection();
    try {
      try { document.execCommand('styleWithCSS', false, true); } catch { /* opsional */ }
      action();
    } catch {
      /* perintah gagal: abaikan */
    }
    sync({ repaint });
  }, [restoreSelection, sync]);

  const handlePaste = useCallback((event) => {
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain') || '';
    if (text) {
      try { document.execCommand('insertText', false, text); } catch { /* abaikan */ }
    }
    sync({ repaint: true });
  }, [sync]);

  const findNextPlaceholder = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const marks = root.querySelectorAll('.manual-placeholder');
    if (!marks.length) return;
    markIndex.current = (markIndex.current + 1) % marks.length;
    const target = marks[markIndex.current];
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('manual-placeholder-focus');
    setTimeout(() => target.classList.remove('manual-placeholder-focus'), 1400);
    const range = document.createRange();
    range.setStartAfter(target);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    savedRange.current = range.cloneRange();
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line bg-surface px-3 py-2">
        <Toolbar>
          <ToolButton title="Undo (Ctrl+Z)" onClick={() => run(() => execCommand('undo'), false)}>↶</ToolButton>
          <ToolButton title="Redo (Ctrl+Shift+Z)" onClick={() => run(() => execCommand('redo'), false)}>↷</ToolButton>
          <Divider />
          <ToolSelect
            label="Gaya paragraf"
            title="Heading / Paragraf"
            value={block}
            onChange={(value) => {
              setBlock(value);
              run(() => execCommand('formatBlock', `<${value}>`));
            }}
            options={BLOCK_OPTIONS}
          />
          <ToolFontSelect
            label="Font"
            title="Font family (font standar Microsoft Word / Office)"
            value={font}
            onChange={(value) => {
              setFont(value);
              run(() => applyStyle({ fontFamily: value }));
            }}
          />
          <ToolSelect
            label="Ukuran font"
            title="Font size"
            value={String(size)}
            onChange={(value) => {
              const next = Number(value);
              setSize(next);
              run(() => applyStyle({ fontSize: `${next}px` }));
            }}
            options={FONT_SIZES.map((item) => ({ value: String(item), label: `${item}px` }))}
          />
          <Divider />
          <ToolButton title="Bold (Ctrl+B)" onClick={() => run(() => execCommand('bold'))}>
            <strong>B</strong>
          </ToolButton>
          <ToolButton title="Italic (Ctrl+I)" onClick={() => run(() => execCommand('italic'))}>
            <em>I</em>
          </ToolButton>
          <ToolButton title="Underline (Ctrl+U)" onClick={() => run(() => execCommand('underline'))}>
            <span className="underline">U</span>
          </ToolButton>
          <ToolButton title="Strikethrough" onClick={() => run(() => execCommand('strikeThrough'))}>
            <span className="line-through">S</span>
          </ToolButton>
          <Divider />
          <ToolColor
            label="Warna teks"
            value={color}
            onChange={(value) => {
              setColor(value);
              run(() => execCommand('foreColor', value));
            }}
          />
          <ToolColor
            label="Warna highlight"
            icon="▨"
            value={highlight}
            onChange={(value) => {
              setHighlight(value);
              run(() => applyStyle({ backgroundColor: value }));
            }}
          />
          <Divider />
          <ToolButton title="Rata kiri" onClick={() => run(() => execCommand('justifyLeft'))}>⯇</ToolButton>
          <ToolButton title="Rata tengah" onClick={() => run(() => execCommand('justifyCenter'))}>≡</ToolButton>
          <ToolButton title="Rata kanan" onClick={() => run(() => execCommand('justifyRight'))}>⯈</ToolButton>
          <ToolButton title="Rata kanan-kiri (justify)" onClick={() => run(() => execCommand('justifyFull'))}>☰</ToolButton>
          <Divider />
          <ToolButton title="Bullet list" onClick={() => run(() => execCommand('insertUnorderedList'))}>•≡</ToolButton>
          <ToolButton title="Numbered list" onClick={() => run(() => execCommand('insertOrderedList'))}>1≡</ToolButton>
          <Divider />
          {placeholderCount > 0 && (
            <ToolButton
              title="Lompat ke placeholder merah berikutnya"
              onClick={findNextPlaceholder}
              keepSelection={false}
            >
              <span className="text-phfg">Cari Placeholder Merah</span>
              <span className="ml-1 rounded-full px-1.5 text-[0.62rem] font-bold" style={{ background: 'var(--ph-bg)', color: 'var(--ph-fg)' }}>
                {placeholderCount}
              </span>
            </ToolButton>
          )}
        </Toolbar>
      </div>

      <div className="canvas-dots min-h-0 flex-1 overflow-auto p-3 sm:p-6">
        <div className="mx-auto w-full" style={{ maxWidth: 860 }}>
          <div className="paper docx-paper rounded-[10px] px-7 py-8 sm:px-12 sm:py-12">
            <div
              ref={rootRef}
              className="docx-editable"
              contentEditable
              suppressContentEditableWarning
              spellCheck
              role="textbox"
              aria-multiline="true"
              aria-label="Isi dokumen Word"
              onInput={handleInput}
              onBlur={() => sync({ repaint: true })}
              onPaste={handlePaste}
            />
          </div>
          <p className="mt-3 text-center text-[0.68rem] text-muted">
            A4 · Klik teks untuk mengedit langsung. Badge merah wajib diganti manual sebelum dikirim.
          </p>
        </div>
      </div>
    </div>
  );
}


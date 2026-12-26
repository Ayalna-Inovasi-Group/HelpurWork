import { useCallback, useEffect, useRef } from 'react';
import { getCaretOffset, paintPlaceholders, setCaretOffset } from './editorUtils.js';

/**
 * Blok teks contentEditable yang tidak dikontrol React. Nilai awal ditulis
 * sekali ke DOM; perubahan dari luar (mis. balasan AI) baru ditulis bila
 * berbeda dari HTML yang terakhir dikirim komponen ini — jadi kursor tidak
 * melompat saat user mengetik.
 */
export default function EditableBlock({
  html = '',
  as: Tag = 'div',
  className = '',
  style,
  placeholder,
  ariaLabel,
  onCommit,
  onActivate,
  register,
  fieldKey,
}) {
  const ref = useRef(null);
  const last = useRef(null);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  const paint = useCallback(() => {
    const root = ref.current;
    if (!root) return;
    const active = document.activeElement;
    const focused = active === root || root.contains(active);
    const offset = focused ? getCaretOffset(root) : null;
    paintPlaceholders(root);
    if (focused && offset != null) setCaretOffset(root, offset);
  }, []);

  const commit = useCallback((next) => {
    const root = ref.current;
    if (!root) return;
    const value = next ?? root.innerHTML;
    last.current = value;
    onCommitRef.current?.(value);
  }, []);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.innerHTML = html || '';
    last.current = html || '';
    paintPlaceholders(root);
    if (register) {
      register(fieldKey, {
        commitFromDom: () => commit(),
        node: () => ref.current,
      });
    }
    // Hanya saat mount: konten awal ditulis sekali.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const next = html || '';
    if (next === last.current) return;
    last.current = next;
    root.innerHTML = next;
    paintPlaceholders(root);
  }, [html]);

  return (
    <Tag
      ref={ref}
      className={`${className} editable-block`}
      style={style}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      role="textbox"
      aria-label={ariaLabel || placeholder || 'Teks'}
      data-placeholder={placeholder}
      onFocus={() => onActivate?.(fieldKey, ref.current)}
      onInput={(event) => {
        if (event.nativeEvent?.isComposing) return;
        paint();
        commit();
      }}
      onPaste={(event) => {
        event.preventDefault();
        const text = event.clipboardData?.getData('text/plain') || '';
        if (text) {
          try { document.execCommand('insertText', false, text); } catch { /* abaikan */ }
        }
        paint();
        commit();
      }}
    />
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Divider, ToolButton, ToolColor, ToolSelect, Toolbar } from './EditorControls.jsx';
import { FONT_SIZES, splitPlaceholders } from './editorUtils.js';
import { analyzeColumns, cellAt, cellRef, colLabel, computeGrid, formatRupiah, parseNumber, statusBadgeClass, withCell } from './xlsxUtils.js';

const MAX_ROWS = 300;
const MAX_COLS = 26;

function normalizeSheet(sheet, index) {
  return {
    id: sheet?.id || `sheet-${index + 1}`,
    name: sheet?.name || `Sheet ${index + 1}`,
    rows: Array.isArray(sheet?.rows) ? sheet.rows : [],
  };
}

function CellValue({ text }) {
  const value = String(text ?? '');
  if (!value) return <span className="xlsx-cell-text" />;
  const parts = splitPlaceholders(value);
  return (
    <span className="xlsx-cell-text">
      {parts.map((part, index) => (
        part.placeholder
          ? <span key={index} className="manual-placeholder">{part.text}</span>
          : <span key={index}>{part.text}</span>
      ))}
    </span>
  );
}

/**
 * Editor Live Preview XLSX (mirip Microsoft Excel).
 * Grid A/B/C + 1/2/3, edit sel langsung, formula bar, toolbar gaya,
 * tambah/hapus baris & kolom, serta tab sheet.
 */
export default function XlsxLiveEditor({ sheets = [], onChange }) {
  const [activeSheet, setActiveSheet] = useState(0);
  const [activeCell, setActiveCell] = useState({ r: 0, c: 0 });
  const [editing, setEditing] = useState(null);
  const gridRef = useRef(null);
  const inputRef = useRef(null);

  const list = sheets.length
    ? sheets.map((sheet, index) => normalizeSheet(sheet, index))
    : [{ id: 'sheet-1', name: 'Sheet 1', rows: [] }];
  const sheetIndex = Math.min(activeSheet, list.length - 1);
  const sheet = list[sheetIndex];
  const rows = sheet.rows;
  const grid = useMemo(() => computeGrid(rows), [rows]);
  const columns = useMemo(() => analyzeColumns(rows), [rows]);
  const colCount = Math.min(MAX_COLS, Math.max(6, ...rows.map((row) => (Array.isArray(row) ? row.length : 0))) + 1);
  const rowCount = Math.min(MAX_ROWS, Math.max(12, rows.length + 3));
  const active = cellAt(rows, activeCell.r, activeCell.c);
  const editingThis = editing && editing.r === activeCell.r && editing.c === activeCell.c;

  useEffect(() => {
    if (activeSheet > list.length - 1) setActiveSheet(0);
  }, [list.length, activeSheet]);

  const updateSheet = useCallback((patch) => {
    const next = list.map((item, index) => (index === sheetIndex ? { ...item, ...patch } : item));
    onChange?.(next);
  }, [list, sheetIndex, onChange]);

  const setCellValue = useCallback((r, c, value) => {
    const nextRows = withCell(rows, r, c, { value });
    updateSheet({ rows: nextRows });
  }, [rows, updateSheet]);

  const updateCellStyle = useCallback((patch) => {
    const current = cellAt(rows, activeCell.r, activeCell.c);
    const nextRows = withCell(rows, activeCell.r, activeCell.c, { style: { ...current.style, ...patch } });
    updateSheet({ rows: nextRows });
  }, [rows, activeCell, updateSheet]);

  const startEditing = useCallback((r, c, initial) => {
    const value = initial !== undefined ? initial : cellAt(rows, r, c).value;
    setActiveCell({ r, c });
    setEditing({ r, c, value });
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [rows]);

  const commitEditing = useCallback((move) => {
    if (!editing) return;
    const { r, c, value } = editing;
    const current = cellAt(rows, r, c);
    if (value !== current.value) setCellValue(r, c, value);
    setEditing(null);
    if (move === 'down') setActiveCell({ r: Math.min(rowCount - 1, r + 1), c });
    else if (move === 'right') setActiveCell({ r, c: Math.min(colCount - 1, c + 1) });
  }, [editing, rows, rowCount, colCount, setCellValue]);

  const handleInputKey = useCallback((event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitEditing('down');
      gridRef.current?.focus();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      commitEditing('right');
      gridRef.current?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setEditing(null);
      gridRef.current?.focus();
    }
  }, [commitEditing]);

  const handleGridKeyDown = useCallback((event) => {
    if (editing) return;
    const { r, c } = activeCell;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActiveCell({ r: Math.min(rowCount - 1, r + 1), c }); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActiveCell({ r: Math.max(0, r - 1), c }); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); setActiveCell({ r, c: Math.min(colCount - 1, c + 1) }); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); setActiveCell({ r, c: Math.max(0, c - 1) }); }
    else if (event.key === 'Tab') { event.preventDefault(); setActiveCell({ r, c: Math.min(colCount - 1, c + 1) }); }
    else if (event.key === 'Enter' || event.key === 'F2') { event.preventDefault(); startEditing(r, c); }
    else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); setCellValue(r, c, ''); }
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      startEditing(r, c, event.key);
    }
  }, [editing, activeCell, rowCount, colCount, startEditing, setCellValue]);

  const addRow = useCallback(() => {
    const at = activeCell.r + 1;
    const next = rows.map((row) => (Array.isArray(row) ? [...row] : []));
    next.splice(at, 0, []);
    updateSheet({ rows: next });
    setActiveCell({ r: at, c: activeCell.c });
  }, [rows, activeCell, updateSheet]);

  const addColumn = useCallback(() => {
    const at = activeCell.c + 1;
    const next = rows.map((row) => {
      const copy = Array.isArray(row) ? [...row] : [];
      while (copy.length < at) copy.push({ value: '' });
      copy.splice(at, 0, { value: '' });
      return copy;
    });
    updateSheet({ rows: next.length ? next : [[]] });
    setActiveCell({ r: activeCell.r, c: at });
  }, [rows, activeCell, updateSheet]);

  const deleteRow = useCallback(() => {
    const next = rows.length <= 1 ? [] : rows.filter((row, i) => i !== activeCell.r);
    updateSheet({ rows: next });
    setActiveCell({ r: Math.max(0, activeCell.r - 1), c: activeCell.c });
  }, [rows, activeCell, updateSheet]);

  const deleteColumn = useCallback(() => {
    const next = rows.map((row) => (Array.isArray(row) ? row.filter((cell, i) => i !== activeCell.c) : []));
    updateSheet({ rows: next });
    setActiveCell({ r: activeCell.r, c: Math.max(0, activeCell.c - 1) });
  }, [rows, activeCell, updateSheet]);

  const addSheet = useCallback(() => {
    const next = [
      ...list,
      { id: `sheet-${Date.now()}`, name: `Sheet ${list.length + 1}`, rows: [[{ value: '' }]] },
    ];
    onChange?.(next);
    setActiveSheet(next.length - 1);
    setActiveCell({ r: 0, c: 0 });
    setEditing(null);
  }, [list, onChange]);

  const selectSheet = useCallback((nextIndex) => {
    setActiveSheet(nextIndex);
    setActiveCell({ r: 0, c: 0 });
    setEditing(null);
  }, []);


  const style = active.style || {};

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line bg-surface px-3 py-2">
        <Toolbar>
          <ToolButton title="Bold" active={Boolean(style.bold)} onClick={() => updateCellStyle({ bold: !style.bold })}>
            <strong>B</strong>
          </ToolButton>
          <ToolButton title="Italic" active={Boolean(style.italic)} onClick={() => updateCellStyle({ italic: !style.italic })}>
            <em>I</em>
          </ToolButton>
          <ToolSelect
            label="Font size"
            title="Font size"
            value={String(style.fontSize || 12)}
            onChange={(value) => updateCellStyle({ fontSize: Number(value) })}
            options={FONT_SIZES.map((item) => ({ value: String(item), label: `${item}px` }))}
          />
          <Divider />
          <ToolColor
            label="Text color"
            value={style.color || '#063737'}
            onChange={(value) => updateCellStyle({ color: value })}
          />
          <ToolColor
            label="Cell background color"
            icon="▤"
            value={style.bgColor || '#ffffff'}
            onChange={(value) => updateCellStyle({ bgColor: value })}
          />
          <Divider />
          <ToolButton title="Align left" active={style.align === 'left'} onClick={() => updateCellStyle({ align: 'left' })}>⯇</ToolButton>
          <ToolButton title="Align center" active={style.align === 'center'} onClick={() => updateCellStyle({ align: 'center' })}>≡</ToolButton>
          <ToolButton title="Align right" active={style.align === 'right'} onClick={() => updateCellStyle({ align: 'right' })}>⯈</ToolButton>
          <Divider />
          <ToolButton title="Add a row below the active cell" onClick={addRow} keepSelection={false}>+ Row</ToolButton>
          <ToolButton title="Add a column to the right of the active cell" onClick={addColumn} keepSelection={false}>+ Column</ToolButton>
          <ToolButton title="Delete the active row" onClick={deleteRow} keepSelection={false}>
            <span className="text-danger">Delete Row</span>
          </ToolButton>
          <ToolButton title="Delete the active column" onClick={deleteColumn} keepSelection={false}>
            <span className="text-danger">Delete Column</span>
          </ToolButton>
        </Toolbar>
      </div>

      <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <span className="min-w-[3.2rem] rounded-lg border border-line bg-surface2 px-2 py-1.5 text-center text-[0.72rem] font-semibold tabular-nums text-fg">
          {cellRef(activeCell.r, activeCell.c)}
        </span>
        <span className="text-[0.68rem] font-semibold italic text-muted">fx</span>
        <input
          value={editingThis ? editing.value : active.value}
          onChange={(event) => setEditing({ r: activeCell.r, c: activeCell.c, value: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitEditing('down');
              gridRef.current?.focus();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              setEditing(null);
              gridRef.current?.focus();
            }
          }}
          onBlur={() => { if (editing) commitEditing(); }}
          placeholder="Type a value or formula, e.g. =SUM(B2:B5)"
          aria-label="Formula bar"
          className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-[0.8rem] text-fg outline-none transition focus:border-accent"
        />
      </div>


      <div className="canvas-dots flex min-h-0 flex-1 flex-col">
        <div
          ref={gridRef}
          tabIndex={0}
          onKeyDown={handleGridKeyDown}
          className="min-h-0 flex-1 overflow-auto outline-none"
          aria-label="Spreadsheet grid"
        >
          <table className="xlsx-table">
            <thead>
              <tr>
                <th className="xlsx-corner" aria-hidden="true" />
                {Array.from({ length: colCount }, (_, c) => (
                  <th key={c} className={`xlsx-colhead ${c === activeCell.c ? 'is-active' : ''}`}>{colLabel(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rowCount }, (_, r) => (
                <tr key={r}>
                  <th className={`xlsx-rowhead ${r === activeCell.r ? 'is-active' : ''}`}>{r + 1}</th>
                  {Array.from({ length: colCount }, (_, c) => {
                    const cell = cellAt(rows, r, c);
                    const cellStyle = cell.style || {};
                    const rawDisplay = grid[r]?.[c] ?? '';
                    const selected = activeCell.r === r && activeCell.c === c;
                    const isEditingCell = editing && editing.r === r && editing.c === c;
                    const isHeaderRow = r === columns.headerRow;
                    const dataIndex = r - columns.headerRow;
                    const zebra = !isHeaderRow && dataIndex > 0 && dataIndex % 2 === 1;
                    const badge = columns.statusCols.has(c) ? statusBadgeClass(rawDisplay) : null;
                    const display = !badge && columns.currencyCols.has(c) && parseNumber(rawDisplay) != null
                      ? formatRupiah(rawDisplay)
                      : rawDisplay;
                    return (
                      <td
                        key={c}
                        className={[
                          'xlsx-cell',
                          selected ? 'is-selected' : '',
                          isHeaderRow ? 'is-header' : '',
                          zebra ? 'is-zebra' : '',
                          badge || '',
                          cellStyle.bold ? 'font-semibold' : '',
                        ].filter(Boolean).join(' ')}
                        style={{
                          background: cellStyle.bgColor || undefined,
                          color: cellStyle.color || undefined,
                          fontWeight: cellStyle.bold ? 700 : 400,
                          fontStyle: cellStyle.italic ? 'italic' : 'normal',
                          fontSize: cellStyle.fontSize ? `${cellStyle.fontSize}px` : undefined,
                          textAlign: cellStyle.align || 'left',
                        }}
                        onClick={() => {
                          if (editing) commitEditing();
                          setActiveCell({ r, c });
                          gridRef.current?.focus({ preventScroll: true });
                        }}
                        onDoubleClick={() => startEditing(r, c)}
                      >
                        {isEditingCell ? (
                          <input
                            ref={inputRef}
                            value={editing.value}
                            onChange={(event) => setEditing({ r, c, value: event.target.value })}
                            onKeyDown={handleInputKey}
                            onBlur={() => { if (editing) commitEditing(); }}
                            onClick={(event) => event.stopPropagation()}
                            onDoubleClick={(event) => event.stopPropagation()}
                            aria-label={`Cell ${cellRef(r, c)}`}
                            className="xlsx-cell-input"
                          />
                        ) : (
                          <CellValue text={display} />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-surface px-3 py-1.5">
          {list.map((item, i) => (
            <button
              key={item.id || i}
              type="button"
              onClick={() => selectSheet(i)}
              className={[
                'rounded-t-lg border-b-2 px-3 py-1.5 text-[0.72rem] font-medium transition',
                i === sheetIndex ? 'border-accent bg-surface2 text-fg' : 'border-transparent text-muted hover:text-fg',
              ].join(' ')}
            >
              {item.name}
            </button>
          ))}
          <button
            type="button"
            onClick={addSheet}
            className="rounded-pill border border-line px-2.5 py-1 text-[0.7rem] font-medium text-muted transition hover:border-accent hover:text-accent"
          >
            + New Sheet
          </button>
          <span className="ml-auto text-[0.64rem] text-muted">
            {rows.length} rows · {Math.max(0, ...rows.map((row) => (Array.isArray(row) ? row.length : 0)))} columns · supports =SUM() and =AVERAGE()
          </span>
        </div>
      </div>
    </div>
  );
}


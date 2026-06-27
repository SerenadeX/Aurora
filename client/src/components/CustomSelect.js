import React, { useState, useRef, useEffect, useCallback } from 'react';

/**
 * CustomSelect — a fully styled dropdown that matches the height and padding
 * of standard <input> elements. Supports keyboard navigation.
 *
 * Props:
 *   value       — current selected value
 *   onChange    — fn(value) called on selection
 *   options     — array of { value, label } OR array of strings
 *   placeholder — shown when value is empty
 *   className   — extra class on the trigger (e.g. 'invalid')
 *   disabled    — boolean
 */
function CustomSelect({ value, onChange, options, placeholder = 'Select...', className = '', disabled = false }) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [listStyle, setListStyle] = useState({});
  const containerRef = useRef(null);
  const listRef = useRef(null);

  // Normalize options to { value, label }
  const normalized = options.map(o =>
    typeof o === 'string' ? { value: o, label: o } : o
  );

  const selectedLabel = normalized.find(o => String(o.value) === String(value))?.label ?? placeholder;

  const close = useCallback(() => {
    setOpen(false);
    setFocusedIndex(-1);
  }, []);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (!containerRef.current?.contains(e.target)) close();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, close]);

  // Scroll focused item into view
  useEffect(() => {
    if (!open || focusedIndex < 0) return;
    const item = listRef.current?.children[focusedIndex];
    item?.scrollIntoView({ block: 'nearest' });
  }, [focusedIndex, open]);

  // Compute fixed position from trigger rect whenever the list opens
  const openList = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setListStyle({
      top: rect.bottom + 4,
      left: rect.left,
      width: rect.width,
    });
    setOpen(true);
  }, []);

  const handleKeyDown = (e) => {
    if (disabled) return;
    switch (e.key) {
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (!open) { openList(); setFocusedIndex(normalized.findIndex(o => String(o.value) === String(value))); }
        else if (focusedIndex >= 0) { onChange(normalized[focusedIndex].value); close(); }
        break;
      case 'ArrowDown':
        e.preventDefault();
        if (!open) { openList(); setFocusedIndex(0); }
        else setFocusedIndex(i => Math.min(i + 1, normalized.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setFocusedIndex(i => Math.max(i - 1, 0));
        break;
      case 'Escape':
        close();
        break;
      default:
        break;
    }
  };

  const handleSelect = (val) => {
    onChange(val);
    close();
  };

  return (
    <div
      ref={containerRef}
      className={`custom-select-container${open ? ' open' : ''}${disabled ? ' disabled' : ''}`}
      style={{ position: 'relative', userSelect: 'none' }}
    >
      {/* Trigger button — same padding/height as <input> */}
      <div
        className={`custom-select-trigger form-input ${className}`}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onClick={() => { if (!disabled) { if (open) { close(); } else { openList(); setFocusedIndex(normalized.findIndex(o => String(o.value) === String(value))); } } }}
        onKeyDown={handleKeyDown}
      >
        <span className="custom-select-value">{selectedLabel}</span>
        <span className="custom-select-arrow" aria-hidden="true">
          {open ? '▲' : '▼'}
        </span>
      </div>

      {/* Dropdown list */}
      {open && (
        <ul
          ref={listRef}
          className="custom-select-list"
          role="listbox"
          style={listStyle}
        >
          {normalized.map((opt, i) => (
            <li
              key={opt.value}
              className={`custom-select-option${String(opt.value) === String(value) ? ' selected' : ''}${i === focusedIndex ? ' focused' : ''}`}
              role="option"
              aria-selected={String(opt.value) === String(value)}
              onMouseDown={(e) => { e.preventDefault(); handleSelect(opt.value); }}
              onMouseEnter={() => setFocusedIndex(i)}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default CustomSelect;

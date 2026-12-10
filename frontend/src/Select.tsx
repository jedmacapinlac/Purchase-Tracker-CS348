import { useEffect, useRef, useState } from "react";
import type { Option } from "./api";

interface Props {
  value: number | null;
  options: Option[];
  onChange: (id: number | null) => void;
  placeholder?: string;
  /** Adds a first choice that maps to null, e.g. "All" on the report filters. */
  emptyLabel?: string;
  /** When given, the menu gets an "+ Add" row that creates a new option in the database. */
  onCreate?: (name: string) => Promise<Option>;
  createLabel?: string;
}

type Item = { id: number | null; name: string };

export default function Select({ value, options, onChange, placeholder = "Choose…", emptyLabel, onCreate, createLabel = "Add new" }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const items: Item[] = emptyLabel !== undefined ? [{ id: null, name: emptyLabel }, ...options] : options;
  const selected = items.find((i) => i.id === value);

  const close = () => { setOpen(false); setAdding(false); setDraft(""); setError(""); };

  // Close when clicking anywhere outside the component.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const openMenu = () => { setOpen(true); setActive(Math.max(0, items.findIndex((i) => i.id === value))); };
  const pick = (id: number | null) => { onChange(id); close(); };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (adding) { if (e.key === "Escape") { e.preventDefault(); close(); } return; }
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); openMenu(); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (items[active]) pick(items[active].id); }
    else if (e.key === "Tab") close();
  };

  const create = async () => {
    if (!onCreate || !draft.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const created = await onCreate(draft.trim());
      pick(created.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`select${open ? " open" : ""}`} ref={ref} onKeyDown={onKeyDown}>
      <button type="button" className="select-trigger" aria-haspopup="listbox" aria-expanded={open}
        onClick={() => (open ? close() : openMenu())}>
        <span className={selected ? "" : "placeholder"}>{selected ? selected.name : placeholder}</span>
        <span className="chev" aria-hidden />
      </button>

      {open && (
        <div className="select-menu">
          <ul className="select-options" role="listbox">
            {items.length === 0 && <li className="select-empty">Nothing here yet</li>}
            {items.map((item, i) => (
              <li key={item.id ?? "empty"} role="option" aria-selected={item.id === value}
                className={`select-option${item.id === value ? " selected" : ""}${i === active ? " active" : ""}`}
                onMouseEnter={() => setActive(i)} onClick={() => pick(item.id)}>
                {item.name}
              </li>
            ))}
          </ul>

          {onCreate && (
            <div className="select-add">
              {adding ? (
                <div className="select-add-row">
                  <input autoFocus value={draft} maxLength={60} placeholder="Name"
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); create(); } }} />
                  <button type="button" className="btn small primary" disabled={busy || !draft.trim()} onClick={create}>
                    {busy ? "…" : "Add"}
                  </button>
                </div>
              ) : (
                <button type="button" className="select-add-btn" onClick={() => setAdding(true)}>+ {createLabel}</button>
              )}
              {error && <p className="select-error">{error}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { api } from "./api";
import type { Kind, UsageItem } from "./api";

const SECTIONS: { kind: Kind; title: string; singular: string }[] = [
  { kind: "categories", title: "Categories", singular: "category" },
  { kind: "stores", title: "Stores", singular: "store" },
  { kind: "tags", title: "Tags", singular: "tag" },
];

export default function ManagePage() {
  const [data, setData] = useState<Record<Kind, UsageItem[]> | null>(null);
  const [error, setError] = useState("");

  const load = () => api.manage().then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  return (
    <div>
      {error && <p className="error">{error}</p>}
      <div className="manage-grid">
        {SECTIONS.map((s) => (
          <LookupCard key={s.kind} {...s} items={data?.[s.kind] ?? []} onChanged={load} />
        ))}
      </div>
    </div>
  );
}

interface CardProps {
  kind: Kind;
  title: string;
  singular: string;
  items: UsageItem[];
  onChanged: () => Promise<unknown>;
}

function LookupCard({ kind, title, singular, items, onChanged }: CardProps) {
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [error, setError] = useState("");

  // Runs an API call, reloads the lists, and shows any server error (e.g. duplicate name) on this card.
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try { await fn(); await onChanged(); return true; }
    catch (err) { setError((err as Error).message); return false; }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.trim() && (await run(() => api.createLookup(kind, draft.trim())))) setDraft("");
  };

  const save = async (id: number) => {
    if (editName.trim() && (await run(() => api.renameLookup(kind, id, editName.trim())))) setEditingId(null);
  };

  const remove = async (item: UsageItem) => {
    const note = kind === "tags" && item.purchase_count
      ? ` It will be removed from ${item.purchase_count} purchase${item.purchase_count === 1 ? "" : "s"}.`
      : "";
    if (confirm(`Delete ${singular} "${item.name}"?${note}`)) await run(() => api.deleteLookup(kind, item.id));
  };

  return (
    <section className="card lookup">
      <header className="lookup-head">
        <h2 className="section-title">{title}</h2>
        <span className="count">{items.length}</span>
      </header>

      <form className="lookup-add" onSubmit={add}>
        <input value={draft} maxLength={60} placeholder={`New ${singular}`} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn small primary" disabled={!draft.trim()}>Add</button>
      </form>

      {error && <p className="error small">{error}</p>}

      <ul className="lookup-list">
        {items.length === 0 && <li className="empty">None yet</li>}
        {items.map((item) => {
          // Stores/categories still referenced by purchases can't be deleted (foreign key).
          const locked = kind !== "tags" && item.purchase_count > 0;
          return (
            <li key={item.id}>
              {editingId === item.id ? (
                <form className="lookup-edit" onSubmit={(e) => { e.preventDefault(); save(item.id); }}>
                  <input autoFocus value={editName} maxLength={60} onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setEditingId(null)} />
                  <button className="btn small primary" disabled={!editName.trim()}>Save</button>
                  <button type="button" className="btn small" onClick={() => setEditingId(null)}>Cancel</button>
                </form>
              ) : (
                <>
                  <span className="lookup-name">{item.name}</span>
                  <span className="usage">{item.purchase_count} used</span>
                  <div className="row-actions">
                    <button className="btn small" onClick={() => { setEditingId(item.id); setEditName(item.name); setError(""); }}>
                      Rename
                    </button>
                    <button className="btn small danger" disabled={locked} onClick={() => remove(item)}
                      title={locked ? `Used by ${item.purchase_count} purchase(s); reassign them first` : undefined}>
                      Delete
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

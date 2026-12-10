import { useEffect, useState } from "react";
import { api } from "./api";
import type { Option, Purchase, PurchaseInput, Store } from "./api";
import Select from "./Select";

const byName = <T extends Option>(a: T, b: T) => a.name.localeCompare(b.name);

const today = () => new Date().toISOString().slice(0, 10);

export default function PurchasesPage() {
  // Dropdown / checkbox options are loaded from the database, never hardcoded.
  const [categories, setCategories] = useState<Option[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [tags, setTags] = useState<Option[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const blank = (): PurchaseInput => ({
    purchase_date: today(), amount: "", description: "",
    store_id: stores[0]?.id ?? 0, category_id: categories[0]?.id ?? 0, tag_ids: [],
  });
  const [form, setForm] = useState<PurchaseInput>(blank());

  const refresh = () => api.purchases().then(setPurchases).catch((e) => setError(e.message));

  useEffect(() => {
    Promise.all([api.categories(), api.stores(), api.tags()])
      .then(([c, s, t]) => {
        setCategories(c); setStores(s); setTags(t);
        setForm((f) => ({ ...f, category_id: c[0]?.id ?? 0, store_id: s[0]?.id ?? 0 }));
      })
      .catch((e) => setError(e.message));
    refresh();
  }, []);

  const reset = () => { setEditingId(null); setForm(blank()); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!form.store_id || !form.category_id) { setError("Pick a store and a category."); return; }
    try {
      if (editingId === null) await api.createPurchase(form);
      else await api.updatePurchase(editingId, form);
      reset();
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const edit = (p: Purchase) => {
    setEditingId(p.id);
    setForm({
      purchase_date: p.purchase_date, amount: String(p.amount), description: p.description ?? "",
      store_id: p.store_id, category_id: p.category_id, tag_ids: p.tag_ids,
    });
  };

  const remove = async (id: number) => {
    if (!confirm("Delete this purchase?")) return;
    try { await api.deletePurchase(id); await refresh(); } catch (err) { setError((err as Error).message); }
  };

  // New stores/categories are inserted in the DB, then added to the local list so they appear immediately.
  const addStore = async (name: string) => {
    const s = await api.createLookup<Store>("stores", name);
    setStores((prev) => [...prev, s].sort(byName));
    return s;
  };
  const addCategory = async (name: string) => {
    const c = await api.createLookup("categories", name);
    setCategories((prev) => [...prev, c].sort(byName));
    return c;
  };

  // Inline "+ New tag" chip: creates the tag and checks it on the current purchase.
  const [newTag, setNewTag] = useState<string | null>(null);
  const addTag = async () => {
    const name = newTag?.trim();
    if (!name) { setNewTag(null); return; }
    try {
      const t = await api.createLookup("tags", name);
      setTags((prev) => [...prev, t].sort(byName));
      setForm((f) => ({ ...f, tag_ids: [...f.tag_ids, t.id] }));
      setNewTag(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleTag = (id: number) =>
    setForm((f) => ({ ...f, tag_ids: f.tag_ids.includes(id) ? f.tag_ids.filter((t) => t !== id) : [...f.tag_ids, id] }));

  return (
    <div>
      <h2 className="section-title">{editingId === null ? "Add purchase" : `Edit purchase #${editingId}`}</h2>
      {error && <p className="error">{error}</p>}
      <form onSubmit={submit} className="form card">
        <label>Date
          <input type="date" required value={form.purchase_date}
            onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} />
        </label>
        <label>Amount
          <input type="number" step="0.01" min="0" required value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        </label>
        <label>Description
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </label>
        <div className="field">Store
          <Select value={form.store_id || null} options={stores} placeholder="Choose a store"
            onChange={(id) => setForm((f) => ({ ...f, store_id: id ?? 0 }))}
            onCreate={addStore} createLabel="Add store" />
        </div>
        <div className="field">Category
          <Select value={form.category_id || null} options={categories} placeholder="Choose a category"
            onChange={(id) => setForm((f) => ({ ...f, category_id: id ?? 0 }))}
            onCreate={addCategory} createLabel="Add category" />
        </div>
        <fieldset>
          <legend>Tags</legend>
          {tags.map((t) => (
            <label key={t.id} className="check">
              <input type="checkbox" checked={form.tag_ids.includes(t.id)} onChange={() => toggleTag(t.id)} /> {t.name}
            </label>
          ))}
          {newTag === null ? (
            <button type="button" className="tag-add" onClick={() => setNewTag("")}>+ New tag</button>
          ) : (
            <span className="tag-add-row">
              <input autoFocus value={newTag} maxLength={60} placeholder="Tag name"
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); addTag(); }
                  if (e.key === "Escape") setNewTag(null);
                }} />
              <button type="button" className="btn small primary" onClick={addTag}>Add</button>
              <button type="button" className="btn small" onClick={() => setNewTag(null)}>Cancel</button>
            </span>
          )}
        </fieldset>
        <div className="actions">
          <button type="submit" className="btn primary">{editingId === null ? "Add purchase" : "Save changes"}</button>
          {editingId !== null && <button type="button" className="btn" onClick={reset}>Cancel</button>}
        </div>
      </form>

      <h2 className="section-title">Purchases</h2>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Description</th><th>Store</th><th>Category</th><th>Tags</th><th className="num">Amount</th><th></th></tr></thead>
          <tbody>
            {purchases.length === 0 && <tr><td colSpan={7} className="empty">No purchases yet.</td></tr>}
            {purchases.map((p) => (
              <tr key={p.id}>
                <td>{p.purchase_date}</td><td>{p.description}</td><td>{p.store}</td><td>{p.category}</td>
                <td>{p.tags.map((t) => <span key={t} className="pill">{t}</span>)}</td>
                <td className="num">${Number(p.amount).toFixed(2)}</td>
                <td>
                  <div className="row-actions">
                    <button className="btn small" onClick={() => edit(p)}>Edit</button>
                    <button className="btn small danger" onClick={() => remove(p.id)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

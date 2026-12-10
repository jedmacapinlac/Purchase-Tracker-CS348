import { useEffect, useState } from "react";
import { api } from "./api";
import type { Option, Report, ReportFilters, Store } from "./api";
import Select from "./Select";

const money = (n: number) => `$${Number(n).toFixed(2)}`;

export default function ReportPage() {
  // Filter dropdowns are populated from the database.
  const [categories, setCategories] = useState<Option[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [filters, setFilters] = useState<ReportFilters>({});
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.categories(), api.stores()])
      .then(([c, s]) => { setCategories(c); setStores(s); })
      .catch((e) => setError(e.message));
  }, []);

  const set = (k: keyof ReportFilters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters({ ...filters, [k]: e.target.value });

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try { setReport(await api.report(filters)); } catch (err) { setError((err as Error).message); }
  };

  return (
    <div>
      <h2 className="section-title">Filters</h2>
      {error && <p className="error">{error}</p>}
      <form onSubmit={run} className="form card">
        <label>From <input type="date" value={filters.start ?? ""} onChange={set("start")} /></label>
        <label>To <input type="date" value={filters.end ?? ""} onChange={set("end")} /></label>
        <div className="field">Category
          <Select value={filters.category_id ? Number(filters.category_id) : null} options={categories} emptyLabel="All"
            onChange={(id) => setFilters((f) => ({ ...f, category_id: id == null ? "" : String(id) }))} />
        </div>
        <div className="field">Store
          <Select value={filters.store_id ? Number(filters.store_id) : null} options={stores} emptyLabel="All"
            onChange={(id) => setFilters((f) => ({ ...f, store_id: id == null ? "" : String(id) }))} />
        </div>
        <label>Min amount <input type="number" step="0.01" min="0" value={filters.min_amount ?? ""} onChange={set("min_amount")} /></label>
        <label>Max amount <input type="number" step="0.01" min="0" value={filters.max_amount ?? ""} onChange={set("max_amount")} /></label>
        <div className="actions"><button type="submit" className="btn primary">Run report</button></div>
      </form>

      {report && (
        <>
          <div className="stats">
            <div className="stat"><b>{report.stats.count}</b><span>Purchases</span></div>
            <div className="stat"><b>{money(report.stats.total)}</b><span>Total</span></div>
            <div className="stat"><b>{money(report.stats.average)}</b><span>Average</span></div>
            <div className="stat"><b>{money(report.stats.largest)}</b><span>Largest</span></div>
          </div>

          <h2 className="section-title">By category</h2>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Category</th><th className="num">Count</th><th className="num">Total</th></tr></thead>
              <tbody>
                {report.by_category.length === 0 && <tr><td colSpan={3} className="empty">No matching purchases.</td></tr>}
                {report.by_category.map((r) => (
                  <tr key={r.category}><td>{r.category}</td><td className="num">{r.count}</td><td className="num">{money(r.total)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="section-title">Matching purchases</h2>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Description</th><th>Store</th><th>Category</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {report.purchases.length === 0 && <tr><td colSpan={5} className="empty">No matching purchases.</td></tr>}
                {report.purchases.map((p) => (
                  <tr key={p.id}><td>{p.purchase_date}</td><td>{p.description}</td><td>{p.store}</td><td>{p.category}</td><td className="num">{money(p.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

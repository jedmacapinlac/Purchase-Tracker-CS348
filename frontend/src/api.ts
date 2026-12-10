const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8001";

export interface Option { id: number; name: string }
export interface Store extends Option { location: string | null }
export type Kind = "categories" | "stores" | "tags";
export interface UsageItem extends Option { purchase_count: number }

export interface Purchase {
  id: number;
  purchase_date: string;
  amount: number;
  description: string | null;
  store_id: number;
  store: string;
  category_id: number;
  category: string;
  tags: string[];
  tag_ids: number[];
}

export interface PurchaseInput {
  purchase_date: string;
  amount: string;
  description: string;
  store_id: number;
  category_id: number;
  tag_ids: number[];
}

export interface ReportFilters {
  start?: string;
  end?: string;
  category_id?: string;
  store_id?: string;
  min_amount?: string;
  max_amount?: string;
}

export interface Report {
  purchases: Omit<Purchase, "tags" | "tag_ids" | "store_id" | "category_id">[];
  stats: { count: number; total: number; average: number; largest: number };
  by_category: { category: string; count: number; total: number }[];
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  categories: () => request<Option[]>("/categories"),
  stores: () => request<Store[]>("/stores"),
  tags: () => request<Option[]>("/tags"),
  manage: () => request<Record<Kind, UsageItem[]>>("/manage"),
  createLookup: <T extends Option = Option>(kind: Kind, name: string) =>
    request<T>(`/${kind}`, { method: "POST", body: JSON.stringify({ name }) }),
  renameLookup: (kind: Kind, id: number, name: string) =>
    request<Option>(`/${kind}/${id}`, { method: "PUT", body: JSON.stringify({ name }) }),
  deleteLookup: (kind: Kind, id: number) => request<void>(`/${kind}/${id}`, { method: "DELETE" }),
  purchases: () => request<Purchase[]>("/purchases"),
  createPurchase: (p: PurchaseInput) =>
    request<Purchase>("/purchases", { method: "POST", body: JSON.stringify(p) }),
  updatePurchase: (id: number, p: PurchaseInput) =>
    request<Purchase>(`/purchases/${id}`, { method: "PUT", body: JSON.stringify(p) }),
  deletePurchase: (id: number) => request<void>(`/purchases/${id}`, { method: "DELETE" }),
  report: (f: ReportFilters) => {
    const q = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => v && q.set(k, v));
    return request<Report>(`/report?${q}`);
  },
};

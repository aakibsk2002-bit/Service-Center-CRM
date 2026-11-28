"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";

interface Brand { id: number; category_id: number; name: string; active: boolean }
interface Cat { id: number; name: string }
interface Issue { id: number; name: string; needs_pickup_test: boolean; sort_order: number; active: boolean }

export default function IssuesPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Issue[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [cats, setCats] = useState<Cat[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [bCat, setBCat] = useState("");
  const [bName, setBName] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.from("issue_categories").select("*").order("sort_order").order("name");
    setRows((data ?? []) as Issue[]);
    const c = await supabase.from("product_categories").select("id,name").order("sort_order");
    setCats((c.data ?? []) as Cat[]);
    const b = await supabase.from("product_brands").select("*").order("name");
    setBrands((b.data ?? []) as Brand[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (profile && profile.role !== "admin") return <div className="panel p-5 text-sm">Only an admin can manage issue categories.</div>;

  const upd = async (id: number, patch: Partial<Issue>) => {
    const { error } = await supabase.from("issue_categories").update(patch).eq("id", id);
    setError(error?.message ?? ""); load();
  };
  const add = async () => {
    if (!name.trim()) return;
    const { error } = await supabase.from("issue_categories").insert({ name: name.trim(), needs_pickup_test: false, sort_order: (rows.at(-1)?.sort_order ?? 0) + 1 });
    if (error) return setError(error.message);
    setName(""); setError(""); load();
  };

  const addBrand = async () => {
    const cid = Number(bCat);
    if (!cid || !bName.trim()) return setError("Choose a product type and type the brand name.");
    const { error } = await supabase.from("product_brands").insert({ category_id: cid, name: bName.trim() });
    if (error) return setError(error.message);
    setBName(""); setError(""); load();
  };
  const delBrand = async (b: Brand) => {
    if (!confirm(`Delete the brand "${b.name}"? Jobs and products already saved keep their brand name.`)) return;
    const { error } = await supabase.from("product_brands").delete().eq("id", b.id);
    setError(error?.message ?? ""); load();
  };
  const updBrand = async (id: number, patch: Partial<Brand>) => {
    const { error } = await supabase.from("product_brands").update(patch).eq("id", id);
    setError(error?.message ?? ""); load();
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Issue categories</h1>
        <p className="text-sm text-slate-600">
          The category chosen at inward (for example Paper pickup issue). The paper pickup test (50 to 60 pages) is optional everywhere. Use <b>Require paper pickup test</b> only on the categories where it must be completed before the job can be marked Ready.
        </p>
      </div>
      {error && <div className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">{error}</div>}
      <div className="panel divide-y divide-line">
        {rows.map((r) => (
          <div key={r.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 text-sm ${r.active ? "" : "opacity-50"}`}>
            <input defaultValue={r.name} onBlur={(e) => e.target.value.trim() && e.target.value !== r.name && upd(r.id, { name: e.target.value.trim() })} className="field field-sm w-56" />
            {r.needs_pickup_test ? (
              <span className="flex items-center gap-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
                Paper pickup test compulsory
                <button type="button" className="text-red-700 underline" onClick={() => upd(r.id, { needs_pickup_test: false })}>Remove</button>
              </span>
            ) : (
              <button type="button" className="text-xs text-slate-500 underline" onClick={() => upd(r.id, { needs_pickup_test: true })}>Require paper pickup test</button>
            )}
            <label className="flex items-center gap-2"><input type="checkbox" checked={r.active} onChange={(e) => upd(r.id, { active: e.target.checked })} /> Active</label>
          </div>
        ))}
      </div>
      <div className="panel flex flex-wrap items-center gap-3 p-4 text-sm">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New issue category" className="field w-56" />
        <button className="btn btn-primary btn-sm" onClick={add}>Add</button>
      </div>
      <div>
        <h2 className="text-lg font-semibold text-ink">Brands (dropdown at inward)</h2>
        <p className="text-sm text-slate-600">Brands listed here appear in the Brand dropdown for that product type. Staff can still type another brand.</p>
      </div>
      <div className="panel p-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <select value={bCat} onChange={(e) => setBCat(e.target.value)} className="field">
            <option value="">Product type</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input value={bName} onChange={(e) => setBName(e.target.value)} placeholder="New brand" className="field w-44" />
          <button className="btn btn-primary btn-sm" onClick={addBrand}>Add brand</button>
        </div>
      </div>
      {cats.map((c) => {
        const list = brands.filter((b) => b.category_id === c.id);
        if (!list.length) return null;
        return (
          <div key={c.id} className="panel p-4 text-sm">
            <div className="mb-2 font-medium">{c.name}</div>
            <div className="flex flex-wrap gap-2">
              {list.map((b) => (
                <label key={b.id} className={`flex items-center gap-1.5 rounded border border-line px-2 py-1 ${b.active ? "" : "opacity-50"}`}>
                  <input type="checkbox" checked={b.active} onChange={(e) => updBrand(b.id, { active: e.target.checked })} /> {b.name}
                  <button type="button" title="Delete brand" className="ml-1 text-red-700" onClick={() => delBrand(b)}>Delete</button>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

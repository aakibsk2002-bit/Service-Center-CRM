"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { VisitLocation } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import { fetchAllPages } from "@/lib/paged";
import Pager, { slicePage } from "@/components/Pager";

const empty = { name: "", address: "", km: "", pincode: "" };

export default function VisitLocationsPage() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [rows, setRows] = useState<VisitLocation[]>([]);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await fetchAllPages<VisitLocation>((f, t) => supabase.from("visit_locations").select("*").order("name").order("id").range(f, t)));
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? rows.filter((r) => `${r.name} ${r.address ?? ""} ${r.pincode ?? ""}`.toLowerCase().includes(t)) : rows;
  }, [rows, q]);
  const pageRows = useMemo(() => slicePage(filtered, page, pageSize), [filtered, page, pageSize]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setMsg("");
    const km = Number(form.km);
    if (!form.name.trim()) return setError("Enter the location name");
    if (!Number.isFinite(km) || km < 0 || form.km.trim() === "") return setError("Enter the distance in km (0 or more)");
    const payload = { name: form.name.trim(), address: form.address.trim() || null, km, pincode: form.pincode.trim() || null };
    const { error } = editId
      ? await supabase.from("visit_locations").update(payload).eq("id", editId)
      : await supabase.from("visit_locations").insert(payload);
    if (error) return setError(error.message);
    setMsg(editId ? "Location updated. Jobs already recorded keep their old km." : "Location added.");
    setForm(empty); setEditId(null); load();
  };

  const toggle = async (r: VisitLocation) => {
    const { error } = await supabase.from("visit_locations").update({ active: !r.active }).eq("id", r.id);
    if (error) setError(error.message); else load();
  };

  const remove = async (r: VisitLocation) => {
    if (!confirm(`Delete "${r.name}"? Jobs already recorded keep their address and km.`)) return;
    setError(""); setMsg("");
    const { error } = await supabase.from("visit_locations").delete().eq("id", r.id);
    if (error) {
      // a closed (locked) job uses this location, so it cannot be deleted: hide it instead
      await supabase.from("visit_locations").update({ active: false }).eq("id", r.id);
      setMsg(`"${r.name}" is used by closed jobs, so it was hidden instead of deleted.`);
    } else {
      setMsg("Location deleted.");
    }
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Visit locations</h1>
        <p className="text-sm text-slate-600">
          Add the pincode(s) of each area too (several pincodes can be separated by commas). Use Import / Export to load or download the whole list.
          Set the distance (km, one way or round trip as you prefer to pay) for every place an engineer may visit.
          When an engineer or CRM records a site visit, the km of the chosen location is saved on that job and shown in Reports under Visits and km.
        </p>
      </div>
      {error && <div className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">{error}</div>}
      {msg && <div className="rounded border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-800">{msg}</div>}

      <form onSubmit={save} className="panel grid gap-3 p-4 md:grid-cols-[1fr_1.5fr_1fr_7rem_auto] md:items-end">
        <label className="text-xs font-medium text-slate-600">Location name
          <input className="field mt-1 block w-full" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Dhule city" />
        </label>
        <label className="text-xs font-medium text-slate-600">Address / area (optional)
          <input className="field mt-1 block w-full" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </label>
        <label className="text-xs font-medium text-slate-600">Pincode(s)
          <input className="field mono mt-1 block w-full" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} placeholder="425405, 425406" />
        </label>
        <label className="text-xs font-medium text-slate-600">Km
          <input className="field mono mt-1 block w-full" inputMode="decimal" value={form.km} onChange={(e) => setForm({ ...form, km: e.target.value })} />
        </label>
        <div className="flex gap-2">
          <button className="btn btn-primary">{editId ? "Save changes" : "Add location"}</button>
          {editId && <button type="button" className="btn" onClick={() => { setEditId(null); setForm(empty); }}>Cancel</button>}
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-3">
        <input className="field w-72" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search name, area or pincode" />
      </div>
      <Pager page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} onSize={(n) => { setPageSize(n); setPage(1); }} />
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr><th className="th">Location</th><th className="th">Address</th><th className="th">Pincode(s)</th><th className="th text-right">Km</th><th className="th">Status</th><th className="th" /></tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={r.id} className={r.active ? "" : "text-slate-400"}>
                <td className="td font-medium">{r.name}</td>
                <td className="td">{r.address ?? "-"}</td>
                <td className="td mono text-xs">{r.pincode ?? "-"}</td>
                <td className="td mono text-right">{Number(r.km).toFixed(1)}</td>
                <td className="td">{r.active ? "Active" : "Hidden"}</td>
                <td className="td whitespace-nowrap text-right">
                  <button className="btn btn-sm" onClick={() => { setEditId(r.id); setForm({ name: r.name, address: r.address ?? "", km: String(r.km), pincode: r.pincode ?? "" }); }}>Edit</button>{" "}
                  <button className="btn btn-sm" onClick={() => toggle(r)}>{r.active ? "Hide" : "Show"}</button>
                  {isAdmin && <>{" "}<button className="btn btn-danger btn-sm" onClick={() => remove(r)}>Delete</button></>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="td py-6 text-center text-slate-500">No locations yet. Add the first one above.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { readMatrix, downloadTable } from "@/lib/tabular";
import { normHead, type ImportField } from "@/lib/importDefs";

type Row = Record<string, unknown>;
interface Template { id: string; name: string; header_row: number; mapping: Record<string, string> }

interface Props {
  kind: "calls" | "stock" | "locations";
  label: string;
  fields: ImportField[];
  rpc: "import_rma_calls" | "import_stock_list" | "import_visit_locations";
  params?: Record<string, unknown>;
  transform?: (r: Record<string, string>) => Record<string, string>;
  /** the result columns to show in the preview table */
  resultCols: { key: string; label: string }[];
  /** the headline numbers shown after the preview / import */
  summarize: (res: Row[]) => { label: string; value: number; tone?: "good" | "warn" | "bad" }[];
  /** at least one of these must be mapped */
  needOneOf?: string[];
}

/** Find the row that looks most like a heading row (the file may start with a title or blank lines). */
function detectHeaderRow(matrix: string[][], fields: ImportField[]): number {
  const known = new Set<string>();
  for (const f of fields) { known.add(normHead(f.key)); for (const a of f.aliases ?? []) known.add(normHead(a)); known.add(normHead(f.label)); }
  let best = 0, bestScore = -1;
  for (let i = 0; i < Math.min(15, matrix.length); i++) {
    const score = matrix[i].reduce((n, c) => n + (known.has(normHead(c)) ? 1 : 0), 0);
    if (score > bestScore) { best = i; bestScore = score; }
  }
  return bestScore >= 2 ? best + 1 : 1;
}

function autoMap(headers: string[], fields: ImportField[]): Record<string, number> {
  const used = new Set<number>();
  const out: Record<string, number> = {};
  const nh = headers.map(normHead);
  const take = (f: ImportField, test: (h: string) => boolean) => {
    if (out[f.key] !== undefined) return;
    const i = nh.findIndex((h, idx) => !used.has(idx) && h !== "" && test(h));
    if (i >= 0) { out[f.key] = i; used.add(i); }
  };
  for (const f of fields) take(f, (h) => h === normHead(f.key) || h === normHead(f.label));      // exact heading
  for (const f of fields) take(f, (h) => (f.aliases ?? []).some((a) => normHead(a) === h));        // other spellings
  for (const f of fields) take(f, (h) => (f.aliases ?? []).some((a) => normHead(a).length >= 5 && h.includes(normHead(a))));
  return out;
}

export default function SmartImport(p: Props) {
  const [matrix, setMatrix] = useState<string[][]>([]);
  const [fileName, setFileName] = useState("");
  const [headerRow, setHeaderRow] = useState(1);
  const [map, setMap] = useState<Record<string, number>>({});
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tplId, setTplId] = useState("");
  const [tplName, setTplName] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [preview, setPreview] = useState<Row[] | null>(null);
  const [done, setDone] = useState<Row[] | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  // "Only import rows where <column> is one of <values>" (for example one service centre code out of a state-wide list)
  const [fCol, setFCol] = useState<number | "">("");
  const [fVals, setFVals] = useState<string[]>([]);
  const [fSearch, setFSearch] = useState("");

  const loadTemplates = useCallback(async () => {
    const { data } = await supabase.from("import_templates").select("id,name,header_row,mapping").eq("kind", p.kind).order("name");
    setTemplates((data ?? []) as Template[]);
  }, [p.kind]);
  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  const headers = useMemo(() => (matrix[headerRow - 1] ?? []).map((h) => String(h ?? "").trim()), [matrix, headerRow]);
  const dataRows = useMemo(() => matrix.slice(headerRow), [matrix, headerRow]);

  const applyTemplate = useCallback((t: Template, hdrs: string[]) => {
    const nh = hdrs.map(normHead);
    const m: Record<string, number> = {};
    for (const [key, head] of Object.entries(t.mapping)) {
      const i = nh.indexOf(normHead(head));
      if (i >= 0) m[key] = i;
    }
    return m;
  }, []);

  async function pick(f: File | null) {
    setError(""); setPreview(null); setDone(null); setNote(""); setTplId(""); setFCol(""); setFVals([]); setFSearch("");
    if (!f) { setMatrix([]); setFileName(""); return; }
    try {
      const m = await readMatrix(f);
      if (m.length < 2) throw new Error("No data rows found in this file.");
      setMatrix(m); setFileName(f.name);
      const hr = detectHeaderRow(m, p.fields);
      const hdrs = (m[hr - 1] ?? []).map((h) => String(h ?? "").trim());
      // a saved template that fits this file is applied automatically
      let bestT: Template | null = null, bestScore = 0;
      for (const t of templates) {
        const total = Object.keys(t.mapping).length;
        if (!total) continue;
        const hit = Object.keys(applyTemplate(t, (m[t.header_row - 1] ?? []).map((h) => String(h ?? "").trim()))).length;
        const sc = hit / total;
        if (sc > bestScore) { bestScore = sc; bestT = t; }
      }
      if (bestT && bestScore >= 0.8) {
        setHeaderRow(bestT.header_row);
        setMap(applyTemplate(bestT, (m[bestT.header_row - 1] ?? []).map((h) => String(h ?? "").trim())));
        setTplId(bestT.id);
        setNote(`Saved template "${bestT.name}" matched this file and was applied.`);
      } else {
        setHeaderRow(hr);
        setMap(autoMap(hdrs, p.fields));
        setNote("Columns were matched by their headings. Check the matching below, then press Preview.");
      }
    } catch (e) { setError((e as Error).message); setMatrix([]); }
  }

  function changeHeaderRow(n: number) {
    const hr = Math.max(1, Math.min(n || 1, matrix.length - 1));
    setHeaderRow(hr); setPreview(null); setDone(null); setTplId(""); setFCol(""); setFVals([]); setFSearch("");
    setMap(autoMap((matrix[hr - 1] ?? []).map((h) => String(h ?? "").trim()), p.fields));
  }

  function chooseTemplate(id: string) {
    setTplId(id); setPreview(null); setDone(null);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setHeaderRow(t.header_row);
    setMap(applyTemplate(t, (matrix[t.header_row - 1] ?? []).map((h) => String(h ?? "").trim())));
    setNote(`Template "${t.name}" applied. Columns it could not find in this file show as "not in file".`);
  }

  const visibleFields = useMemo(() => p.fields.filter((f) => f.required || !hidden.includes(f.key)), [p.fields, hidden]);
  const hiddenFields = p.fields.filter((f) => !f.required && hidden.includes(f.key));
  const mappedCount = visibleFields.filter((f) => map[f.key] !== undefined).length;
  const needOk = !p.needOneOf || p.needOneOf.some((k) => map[k] !== undefined);
  const reqMissing = visibleFields.filter((f) => f.required && map[f.key] === undefined);

  const BLANK = "(blank)";
  const cellVal = (r: unknown[], i: number) => String(r[i] ?? "").trim() || BLANK;
  const distinct = useMemo(() => {
    if (fCol === "") return [] as { v: string; n: number }[];
    const m = new Map<string, number>();
    for (const r of dataRows) {
      if (!r.some((c) => String(c ?? "").trim() !== "")) continue;
      const v = cellVal(r, fCol);
      m.set(v, (m.get(v) ?? 0) + 1);
    }
    return [...m.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => a.v.localeCompare(b.v, undefined, { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataRows, fCol]);
  const filterOn = fCol !== "" && fVals.length > 0;
  const selectedRows = filterOn ? distinct.filter((d) => fVals.includes(d.v)).reduce((a, d) => a + d.n, 0) : null;

  /** Rows to send (blank lines and rows outside the chosen filter are left out) plus each row's real line number in the file. */
  function buildRows(): { rows: Record<string, unknown>[]; src: number[] } {
    const rows: Record<string, unknown>[] = [];
    const src: number[] = [];
    dataRows.forEach((r, idx) => {
      if (!r.some((c) => String(c ?? "").trim() !== "")) return;
      if (filterOn && !fVals.includes(cellVal(r, fCol as number))) return;
      const o: Record<string, string> = {};
      for (const f of visibleFields) {
        const i = map[f.key];
        if (i !== undefined) o[f.key] = String(r[i] ?? "").trim();
      }
      rows.push(p.transform ? p.transform(o) : o);
      src.push(idx + 1);   // 1-based position below the heading row
    });
    return { rows, src };
  }

  async function runPreview() {
    setBusy("preview"); setError(""); setDone(null);
    try {
      const { rows, src } = buildRows();
      if (rows.length === 0) throw new Error("No rows match your filter. Choose different values or clear the filter.");
      const all: Row[] = [];
      // a preview keeps its own memory of the file, so send it in one piece when possible
      const size = 1200;
      for (let i = 0; i < rows.length; i += size) {
        const { data, error } = await supabase.rpc(p.rpc, { p_rows: rows.slice(i, i + size), p_dry: true, ...(p.params ?? {}) });
        if (error) throw new Error(error.message);
        for (const x of (data ?? []) as Row[]) all.push({ ...x, row_no: src[Number(x.row_no) - 1 + i] ?? Number(x.row_no) + i });
      }
      setPreview(all);
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  }

  async function runImport() {
    setBusy("import"); setError("");
    const all: Row[] = [];
    try {
      const { rows, src } = buildRows();
      if (rows.length === 0) throw new Error("No rows match your filter. Choose different values or clear the filter.");
      for (let i = 0; i < rows.length; i += 100) {
        const { data, error } = await supabase.rpc(p.rpc, { p_rows: rows.slice(i, i + 100), p_dry: false, ...(p.params ?? {}) });
        if (error) throw new Error(error.message);
        for (const x of (data ?? []) as Row[]) all.push({ ...x, row_no: src[Number(x.row_no) - 1 + i] ?? Number(x.row_no) + i });
      }
      setDone(all); setPreview(null);
    } catch (e) {
      setError(`${(e as Error).message}${all.length ? ` (${all.length} rows were already imported before this error)` : ""}`);
      if (all.length) setDone(all);
    }
    setBusy("");
  }

  async function saveTemplate() {
    const name = tplName.trim();
    if (!name) return setError("Type a name for the template first.");
    const mapping: Record<string, string> = {};
    for (const f of visibleFields) if (map[f.key] !== undefined) mapping[f.key] = headers[map[f.key]] ?? "";
    const ex = templates.find((t) => t.name.toLowerCase() === name.toLowerCase());
    const row = { kind: p.kind, name, header_row: headerRow, mapping };
    const { error } = ex ? await supabase.from("import_templates").update(row).eq("id", ex.id) : await supabase.from("import_templates").insert(row);
    if (error) return setError(error.message);
    setError(""); setNote(`Template "${name}" saved. Next time pick it from the list.`); setTplName("");
    await loadTemplates();
  }

  async function deleteTemplate() {
    const t = templates.find((x) => x.id === tplId);
    if (!t || !confirm(`Delete the template "${t.name}"?`)) return;
    await supabase.from("import_templates").delete().eq("id", t.id);
    setTplId(""); await loadTemplates();
  }

  const shown = preview ?? done;
  const summary = shown ? p.summarize(shown) : [];
  const toneCls = (t?: string) => (t === "bad" ? "text-red-700" : t === "warn" ? "text-amber-700" : t === "good" ? "text-emerald-700" : "text-ink");

  function downloadReport() {
    if (!shown) return;
    downloadTable(`import-report.csv`, ["Row in file", ...p.resultCols.map((c) => c.label)],
      shown.map((r) => [Number(r.row_no) + headerRow, ...p.resultCols.map((c) => String(r[c.key] ?? ""))]), "csv");
  }

  return (
    <div className="space-y-4 text-sm">
      <div>
        <label className="text-slate-600">{p.label} (.csv or .xlsx)</label>
        <input key={fileKey} type="file" accept=".csv,.xlsx" onChange={(e) => pick(e.target.files?.[0] ?? null)} className="field mt-1 block w-full max-w-md" />
      </div>

      {error && <div className="rounded border border-red-300 bg-red-50 p-2 text-red-800">{error}</div>}

      {matrix.length > 0 && (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-xs text-slate-600">Saved template
              <select className="field mt-1 block w-56" value={tplId} onChange={(e) => chooseTemplate(e.target.value)}>
                <option value="">None (match by headings)</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-600">Heading row in the file
              <input type="number" min={1} className="field mt-1 block w-24" value={headerRow} onChange={(e) => changeHeaderRow(Number(e.target.value))} />
            </label>
            {tplId && <button className="btn btn-sm text-red-700" onClick={deleteTemplate}>Delete template</button>}
            <div className="text-xs text-slate-500">{fileName}: <b>{dataRows.length}</b> data rows, <b>{mappedCount}</b> of {visibleFields.length} columns matched</div>
          </div>
          {note && <div className="rounded border border-sky-200 bg-sky-50 p-2 text-sky-900">{note}</div>}

          <details open className="rounded border border-line">
            <summary className="cursor-pointer bg-slate-50 px-3 py-2 font-medium">Match the columns of your file</summary>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-line text-slate-500"><th className="px-3 py-2">What we need</th><th className="px-3">Column in your file</th><th className="px-3">First value</th><th className="px-3"></th></tr>
                </thead>
                <tbody>
                  {visibleFields.map((f) => {
                    const i = map[f.key];
                    return (
                      <tr key={f.key} className="border-b border-line last:border-0">
                        <td className="px-3 py-1.5">
                          <div className="font-medium text-ink">{f.label}{f.required ? " *" : ""}</div>
                          {f.hint && <div className="text-slate-500">{f.hint}</div>}
                        </td>
                        <td className="px-3">
                          <select className="field field-sm w-56" value={i === undefined ? "" : String(i)}
                            onChange={(e) => { const m = { ...map }; if (e.target.value === "") delete m[f.key]; else m[f.key] = Number(e.target.value); setMap(m); setPreview(null); setTplId(""); }}>
                            <option value="">not in file</option>
                            {headers.map((h, idx) => <option key={idx} value={idx}>{h || `(column ${idx + 1})`}</option>)}
                          </select>
                        </td>
                        <td className="mono px-3 text-slate-600">{i === undefined ? "" : String(dataRows[0]?.[i] ?? "")}</td>
                        <td className="px-3 text-right">
                          {!f.required && (
                            <button type="button" title="Remove this field from the list" className="text-slate-400 hover:text-red-700"
                              onClick={() => { setHidden([...hidden, f.key]); const m = { ...map }; delete m[f.key]; setMap(m); setPreview(null); setTplId(""); }}>Remove</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {hiddenFields.length > 0 && (
              <div className="flex items-center gap-2 border-t border-line bg-slate-50 px-3 py-2 text-xs">
                <span className="text-slate-600">Add a field back:</span>
                <select className="field field-sm" value="" onChange={(e) => e.target.value && setHidden(hidden.filter((k) => k !== e.target.value))}>
                  <option value="">Choose...</option>
                  {hiddenFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
              </div>
            )}
          </details>

          <details className="rounded border border-line">
            <summary className="cursor-pointer bg-slate-50 px-3 py-2 font-medium">Other way: for each column of your file, choose what it is</summary>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-line text-slate-500"><th className="px-3 py-2">Column in your file</th><th className="px-3">First value</th><th className="px-3">We should save it as</th></tr>
                </thead>
                <tbody>
                  {headers.map((h, idx) => {
                    const cur = visibleFields.find((f) => map[f.key] === idx)?.key ?? "";
                    return (
                      <tr key={idx} className="border-b border-line last:border-0">
                        <td className="px-3 py-1.5 font-medium text-ink">{h || `(column ${idx + 1})`}</td>
                        <td className="mono px-3 text-slate-600">{String(dataRows[0]?.[idx] ?? "")}</td>
                        <td className="px-3">
                          <select className="field field-sm w-56" value={cur}
                            onChange={(e) => {
                              const m = { ...map };
                              if (cur) delete m[cur];
                              if (e.target.value) m[e.target.value] = idx;
                              setMap(m); setPreview(null); setTplId("");
                            }}>
                            <option value="">Do not import this column</option>
                            {p.fields.filter((f) => f.required || !hidden.includes(f.key) || f.key === cur).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>

          <div className="rounded border border-line">
            <div className="flex flex-wrap items-end gap-3 bg-slate-50 px-3 py-2">
              <div className="font-medium">Import only some rows (optional)</div>
              <label className="text-xs text-slate-600">Pick rows by this column
                <select className="field field-sm mt-1 block w-60" value={fCol}
                  onChange={(e) => { setFCol(e.target.value === "" ? "" : Number(e.target.value)); setFVals([]); setFSearch(""); setPreview(null); }}>
                  <option value="">All rows (no filter)</option>
                  {headers.map((h, idx) => <option key={idx} value={idx}>{h || `(column ${idx + 1})`}</option>)}
                </select>
              </label>
              {filterOn && <span className="text-xs text-slate-600">Only <b>{selectedRows}</b> of {dataRows.length} rows will be imported.</span>}
            </div>
            {fCol !== "" && (
              <div className="space-y-2 border-t border-line p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input className="field field-sm w-52" placeholder="Search a value (for example a service centre code)" value={fSearch} onChange={(e) => setFSearch(e.target.value)} />
                  <button className="btn btn-sm" onClick={() => { setFVals([...new Set([...fVals, ...distinct.filter((d) => d.v.toLowerCase().includes(fSearch.trim().toLowerCase())).map((d) => d.v)])]); setPreview(null); }}>Select all shown</button>
                  <button className="btn btn-sm" onClick={() => { setFVals([]); setPreview(null); }}>Clear</button>
                  <span className="text-slate-500">{distinct.length} different values in this column. Nothing selected means all rows are imported.</span>
                </div>
                <div className="grid max-h-56 gap-1 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
                  {distinct.filter((d) => d.v.toLowerCase().includes(fSearch.trim().toLowerCase())).slice(0, 400).map((d) => (
                    <label key={d.v} className={`flex items-center gap-2 rounded border px-2 py-1 text-xs ${fVals.includes(d.v) ? "border-ink bg-slate-50" : "border-line"}`}>
                      <input type="checkbox" checked={fVals.includes(d.v)} onChange={() => { setFVals(fVals.includes(d.v) ? fVals.filter((x) => x !== d.v) : [...fVals, d.v]); setPreview(null); }} />
                      <span className="flex-1 truncate">{d.v}</span><span className="text-slate-500">{d.n} rows</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!needOk && <div className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">Match at least one of: {p.needOneOf!.map((k) => visibleFields.find((f) => f.key === k)?.label).join(", ")}.</div>}
          {reqMissing.length > 0 && <div className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">Required: {reqMissing.map((f) => f.label).join(", ")}.</div>}

          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" disabled={!!busy || !needOk || reqMissing.length > 0} onClick={runPreview}>{busy === "preview" ? "Checking..." : "Preview (nothing is saved)"}</button>
            {preview && <button className="btn btn-primary" disabled={!!busy} onClick={runImport}>{busy === "import" ? "Importing..." : `Import ${selectedRows ?? dataRows.length} rows`}</button>}
            <span className="mx-2 hidden h-6 border-l border-line md:inline-block" />
            <input className="field w-48" placeholder="Template name" value={tplName} onChange={(e) => setTplName(e.target.value)} />
            <button className="btn btn-sm" onClick={saveTemplate}>Save these columns as template</button>
          </div>
        </>
      )}

      {shown && (
        <div className="space-y-3 rounded border border-line p-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="font-medium text-ink">{preview ? "Preview (not saved yet)" : "Import finished"}</span>
            {summary.map((s) => (
              <span key={s.label} className="text-slate-600">{s.label}: <b className={toneCls(s.tone)}>{s.value}</b></span>
            ))}
            <button className="btn btn-sm" onClick={downloadReport}>Download report (CSV)</button>
            {done && <button className="btn btn-sm" onClick={() => { setMatrix([]); setDone(null); setFileKey((k) => k + 1); }}>Import another file</button>}
          </div>
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-line text-slate-500">
                  <th className="px-2 py-1">Row</th>
                  {p.resultCols.map((c) => <th key={c.key} className="px-2">{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {[...shown].sort((a, b) => Number(!!b.error) - Number(!!a.error)).slice(0, 300).map((r, idx) => (
                  <tr key={idx} className={`border-b border-line last:border-0 ${r.error ? "bg-red-50" : ""}`}>
                    <td className="mono px-2 py-1">{Number(r.row_no) + headerRow}</td>
                    {p.resultCols.map((c) => <td key={c.key} className="px-2">{String(r[c.key] ?? "")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length > 300 && <div className="p-2 text-slate-500">Showing the first 300 rows (errors first). The CSV report has all rows.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

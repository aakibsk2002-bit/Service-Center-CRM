"use client";

export const PAGE_SIZES = [25, 50, 75, 100, 200];

/** Rows-per-page dropdown plus Previous / page numbers / Next. page is 1-based. */
export default function Pager({ page, pageSize, total, onPage, onSize }: {
  page: number; pageSize: number; total: number; onPage: (p: number) => void; onSize: (n: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  // window of page numbers around the current page
  const nums: number[] = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(pages, page + 2); i++) nums.push(i);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="text-slate-600">Showing <b>{from}</b> to <b>{to}</b> of <b>{total}</b></div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-slate-600">Rows per page
          <select className="field field-sm" value={pageSize} onChange={(e) => onSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(1)}>First</button>
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        {nums.map((n) => (
          <button key={n} onClick={() => onPage(n)} className={`btn btn-sm ${n === page ? "btn-primary" : ""}`}>{n}</button>
        ))}
        <button className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
        <button className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(pages)}>Last</button>
      </div>
    </div>
  );
}

/** Client-side paging helper for lists that are already fully loaded. */
export function slicePage<T>(rows: T[], page: number, pageSize: number): T[] {
  return rows.slice((page - 1) * pageSize, page * pageSize);
}

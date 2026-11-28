import { supabase } from "@/lib/supabase";
import { JOB_SELECT, type JobFull, type Status } from "@/lib/types";

/** Fetch one page of jobs with customer/device joined. q = serial / name / phone / job no. page is 1-based. */
export async function fetchJobs(opts: { q?: string; status?: Status | "all"; category?: number | null; page?: number; pageSize?: number }) {
  const pageSize = opts.pageSize ?? 25;
  const page = opts.page ?? 1;
  const q = opts.q?.trim();

  let ids: string[] | null = null;
  if (q) {
    const { data, error } = await supabase.rpc("search_jobs", { q });
    if (error) throw error;
    ids = (data as { id: string }[]).map((r) => r.id);
    if (ids.length === 0) return { rows: [] as JobFull[], total: 0 };
  }

  let query = supabase
    .from("job_cards")
    .select(JOB_SELECT, { count: "exact" })
    .order("received_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (ids) query = query.in("id", ids);
  if (opts.status && opts.status !== "all") query = query.eq("status", opts.status);
  if (opts.category) query = query.eq("category_id", opts.category);

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as unknown as JobFull[], total: count ?? 0 };
}

export async function signedUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from("job-files").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Every job that has not been handed back yet (oldest first). Read page by page so nothing is cut off at 400 / 1000 rows. */
export async function fetchActive(max = 6000) {
  const out: JobFull[] = [];
  const page = 1000;
  for (let from = 0; from < max; from += page) {
    const { data, error } = await supabase
      .from("job_cards")
      .select(JOB_SELECT)
      .neq("status", "outward")
      .order("received_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as JobFull[];
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}

/** Exact number of jobs per status, counted by the database. */
export async function fetchStatusCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("job_status_counts");
  if (error) throw error;
  const o: Record<string, number> = {};
  for (const r of (data ?? []) as { status: string; n: number | string }[]) o[r.status] = Number(r.n);
  return o;
}

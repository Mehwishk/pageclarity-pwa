import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Analysis } from "./claude.js";

// Saved analyses, one row per book (not per edition). Stores book details and the
// analysis only, never anything about a child or parent. See supabase/schema.sql.

const TABLE = "book_analyses";

let supabase: SupabaseClient | null | undefined;

/**
 * Accepts the API URL ("https://<ref>.supabase.co") and the usual paste mistakes:
 * surrounding spaces or quotes, a missing https://, a bare project ref, or a
 * dashboard link ("https://supabase.com/dashboard/project/<ref>/...").
 */
export function normalizeSupabaseUrl(raw: string | undefined): string | undefined {
  const value = raw?.trim().replace(/^["']|["']$/g, "").trim().replace(/\/+$/, "");
  if (!value) return undefined;
  const dashboard = value.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dashboard) return `https://${dashboard[1].toLowerCase()}.supabase.co`;
  if (/^[a-z0-9]{15,30}$/i.test(value)) return `https://${value.toLowerCase()}.supabase.co`;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return `${url.protocol}//${url.host}`;
  } catch {
    throw new Error(`SUPABASE_URL isn't a valid address. It should look like https://abcdefghijklmnop.supabase.co (Supabase -> Project Settings -> API -> Project URL).`);
  }
}

/** Returns null when Supabase isn't configured, so caching is simply skipped. */
function db(): SupabaseClient | null {
  if (supabase === undefined) {
    const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^["']|["']$/g, "");
    supabase = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  }
  return supabase;
}

const LEADING_ARTICLE = /^(the|a|an)\s+/;
const simplify = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and");

/**
 * One key per book, shared by all editions: title without bracketed edition or
 * series notes and without a leading article, + first author's last name.
 * Colons are kept on purpose: "Wings of Fire: Moon Rising" must not match
 * "Wings of Fire: The Dragonet Prophecy". A missed match costs one analysis;
 * a wrong match would show the wrong book.
 * "The Giver" / "Lois Lowry" -> "giver|lowry"
 */
export function bookKey(title: string, authors: string[]): string {
  const mainTitle = simplify(title).split(/[(\[]/)[0].trim().replace(LEADING_ARTICLE, "").replace(/[^a-z0-9]/g, "");
  const author = simplify(authors[0] || "").trim();
  // "Lowry, Lois" -> "lowry"; "Lois Lowry" -> "lowry"
  const lastName = (author.includes(",") ? author.split(",")[0] : author.split(/\s+/).pop() || "").replace(/[^a-z0-9]/g, "");
  return `${mainTitle}|${lastName}`;
}

export async function getCachedAnalysis(key: string): Promise<Analysis | null> {
  const client = db();
  if (!client) return null;
  const { data, error } = await client.from(TABLE).select("analysis").eq("book_key", key).maybeSingle();
  if (error) { console.error("cache read failed", error.message); return null; }
  return (data?.analysis as Analysis | undefined) ?? null;
}

/** Explains a failed request: which server it tried and the network error behind "fetch failed". */
function describeError(message: string): string {
  if (!/fetch failed/i.test(message)) return message;
  const host = (() => { try { return new URL(normalizeSupabaseUrl(process.env.SUPABASE_URL) || "").host; } catch { return "(unreadable)"; } })();
  return `couldn't connect to ${host}. Check that SUPABASE_URL is your project's URL (Supabase -> Project Settings -> API) and that the project isn't paused.`;
}

/** Tries one tiny read so setup problems show up before any money is spent. */
export async function checkConnection(): Promise<void> {
  const client = db();
  if (!client) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
  let result;
  try {
    result = await client.from(TABLE).select("book_key").limit(1);
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    throw new Error(`Supabase: ${describeError(String(error))}${cause ? ` (${cause})` : ""}`);
  }
  const { error } = result;
  if (!error) return;
  if (/fetch failed/i.test(error.message)) {
    const cause = (error as unknown as { details?: string }).details;
    throw new Error(`Supabase: ${describeError(error.message)}${cause ? ` Details: ${cause}` : ""}`);
  }
  if (error.code === "42P01" || /does not exist|schema cache/i.test(error.message)) throw new Error("Supabase: the book_analyses table doesn't exist yet. Run supabase/schema.sql in Supabase -> SQL Editor.");
  if (/invalid api key|jwt|unauthorized|permission/i.test(error.message)) throw new Error("Supabase: the key was rejected. SUPABASE_SERVICE_ROLE_KEY must be the service_role (or sb_secret_) key, not the anon/publishable key.");
  throw new Error(`Supabase: ${error.message}`);
}

export async function getCachedKeys(keys: string[]): Promise<Set<string>> {
  const client = db();
  if (!client || keys.length === 0) return new Set();
  const found = new Set<string>();
  for (let i = 0; i < keys.length; i += 200) {
    const { data, error } = await client.from(TABLE).select("book_key").in("book_key", keys.slice(i, i + 200));
    if (error) throw new Error(`cache read failed: ${error.message}`);
    data?.forEach((row) => found.add(row.book_key as string));
  }
  return found;
}

export type CacheRow = { book_key: string; title: string; author: string; isbn?: string; analysis: Analysis; model: string; source: "live" | "batch" };

export async function saveAnalyses(rows: CacheRow[]): Promise<void> {
  const client = db();
  if (!client || rows.length === 0) return;
  const { error } = await client.from(TABLE).upsert(rows, { onConflict: "book_key" });
  if (error) console.error("cache write failed", error.message);
}

export const cacheEnabled = () => db() !== null;

// ----- Parent reports (table book_reports) -----

export const REPORT_REASONS = ["too_high", "too_low", "wrong_details", "missing"] as const;
export type ReportRow = { book_key: string; title: string; author: string; category: string; reason: (typeof REPORT_REASONS)[number]; note?: string };

export async function saveReport(row: ReportRow): Promise<void> {
  const client = db();
  if (!client) throw new Error("Reports need Supabase to be configured.");
  const { error } = await client.from("book_reports").insert(row);
  if (error) throw new Error(`report save failed: ${error.message}`);
}

export async function listReports(): Promise<(ReportRow & { created_at: string })[]> {
  const client = db();
  if (!client) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
  const { data, error } = await client.from("book_reports").select("book_key,title,author,category,reason,note,created_at").order("created_at", { ascending: false }).limit(5000);
  if (error) throw new Error(`report read failed: ${error.message}`);
  return data as (ReportRow & { created_at: string })[];
}

/** Reports saved for this book in the last 24 hours. */
export async function countRecentReports(key: string): Promise<number> {
  const client = db();
  if (!client) return 0;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await client.from("book_reports").select("id", { count: "exact", head: true }).eq("book_key", key).gte("created_at", since);
  if (error) { console.error("report count failed", error.message); return 0; }
  return count ?? 0;
}

/** New analyses made by the live app (not the batch library) in the last few hours. */
export async function countLiveAnalyses(hours: number): Promise<number> {
  const client = db();
  if (!client) return 0;
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const { count, error } = await client.from(TABLE).select("book_key", { count: "exact", head: true }).eq("source", "live").gte("created_at", since);
  if (error) { console.error("analysis count failed", error.message); return 0; }
  return count ?? 0;
}

/** Every saved analysis (for offline checks). */
export async function listAnalyses(): Promise<{ book_key: string; title: string; author: string | null; analysis: Analysis }[]> {
  const client = db();
  if (!client) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
  const rows: { book_key: string; title: string; author: string | null; analysis: Analysis }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from(TABLE).select("book_key,title,author,analysis").order("book_key").range(from, from + 999);
    if (error) throw new Error(`read failed: ${error.message}`);
    rows.push(...(data as typeof rows));
    if (!data || data.length < 1000) return rows;
  }
}

/** Deletes saved analyses so they are analyzed again. */
export async function deleteAnalyses(keys: string[]): Promise<void> {
  const client = db();
  if (!client) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
  for (let i = 0; i < keys.length; i += 200) {
    const { error } = await client.from(TABLE).delete().in("book_key", keys.slice(i, i + 200));
    if (error) throw new Error(`delete failed: ${error.message}`);
  }
}

// ----- Book checks per phone (table scan_events) -----

export type ScanResult = "saved" | "new" | "not_saved" | "limit";
export type ScanRow = { device_id: string; book_key: string; title: string; author: string; result: ScanResult };
const DEVICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The phone's random ID if it looks right, else null (then nothing is recorded). */
export function cleanDeviceId(value: unknown): string | null {
  return typeof value === "string" && DEVICE_ID.test(value) ? value.toLowerCase() : null;
}

/** Records one book check. Never fails the request: counting is a nice-to-have. */
export async function recordScan(row: ScanRow): Promise<void> {
  const client = db();
  if (!client) return;
  try {
    const { error } = await client.from("scan_events").insert(row);
    if (error) console.error("scan count failed", error.message);
  } catch (error) {
    console.error("scan count failed", error);
  }
}

export async function listScans(): Promise<(ScanRow & { created_at: string })[]> {
  const client = db();
  if (!client) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
  const rows: (ScanRow & { created_at: string })[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from("scan_events").select("device_id,book_key,title,author,result,created_at").order("created_at", { ascending: false }).range(from, from + 999);
    if (error) throw new Error(`scan read failed: ${error.message}${/relation|does not exist|schema cache/i.test(error.message) ? " (run the scan_events part of supabase/schema.sql in Supabase -> SQL Editor)" : ""}`);
    rows.push(...(data as (ScanRow & { created_at: string })[]));
    if (!data || data.length < 1000 || rows.length >= 50000) return rows;
  }
}

import { z } from "zod";
import { REPORT_REASONS, bookKey, saveReport } from "./_lib/cache.js";
import { CATEGORY_NAMES } from "./_lib/claude.js";

const ReportSchema = z.object({
  title: z.string().min(1).max(300),
  authors: z.array(z.string().max(200)).max(10).default([]),
  category: z.enum(CATEGORY_NAMES),
  reason: z.enum(REPORT_REASONS),
  note: z.string().max(500).optional(),
});

// POST /api/report  body: { title, authors[], category, reason, note? }
// Saves a parent's report that a result looks wrong. It never changes the saved
// analysis; reports are reviewed and a book is re-checked when several agree.
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send the report as JSON." }, { status: 400 });
  }
  const parsed = ReportSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "That report is missing something." }, { status: 400 });
  const { title, authors, category, reason, note } = parsed.data;
  try {
    await saveReport({ book_key: bookKey(title, authors), title, author: authors[0] || "", category, reason, note: note?.trim() || undefined });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("report failed", error);
    return Response.json({ error: "We couldn't send your report. Please try again." }, { status: 502 });
  }
}

import { z } from "zod";
import { REPORT_REASONS, bookKey, countRecentReports, saveReport } from "./_lib/cache.js";
import { verifyHuman } from "./_lib/turnstile.js";
import { CATEGORY_NAMES } from "./_lib/claude.js";

const ReportSchema = z.object({
  title: z.string().min(1).max(300),
  authors: z.array(z.string().max(200)).max(10).default([]),
  category: z.enum(CATEGORY_NAMES),
  reason: z.enum(REPORT_REASONS),
  note: z.string().max(500).optional(),
  humanToken: z.string().max(4096).optional(),
});

// More reports than this for one book in a day is almost certainly a script.
const DAILY_LIMIT_PER_BOOK = 30;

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
  const { title, authors, category, reason, note, humanToken } = parsed.data;
  if (!(await verifyHuman(humanToken))) {
    return Response.json({ error: "Please complete the quick check, then send again." }, { status: 403 });
  }
  try {
    const key = bookKey(title, authors);
    if ((await countRecentReports(key)) >= DAILY_LIMIT_PER_BOOK) {
      // Pretend it worked so scripts learn nothing; the report is simply not stored.
      return Response.json({ ok: true });
    }
    await saveReport({ book_key: key, title, author: authors[0] || "", category, reason, note: note?.trim() || undefined });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("report failed", error);
    return Response.json({ error: "We couldn't send your report. Please try again." }, { status: 502 });
  }
}

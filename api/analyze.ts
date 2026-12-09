import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { bookKey, cleanDeviceId, countLiveAnalyses, getCachedAnalysis, recordScan, saveAnalyses, type ScanResult } from "./_lib/cache.js";
import { verifyHuman } from "./_lib/turnstile.js";
import { getBookContext } from "./_lib/context.js";
import { AnalysisSchema, BookInputSchema, MODEL, SYSTEM_PROMPT, analysisUserMessage, client, normalizeAnalysis } from "./_lib/claude.js";

// POST /api/analyze  body: { title, authors[], isbn?, year?, publisher?, description? }
// Returns the content analysis JSON for the six PageClarity categories.
// Saved results are reused for every edition of the same book; Claude is only
// called the first time a book is seen.
// A ceiling on new (paid) analyses per day, whatever happens: a safety net if the
// human check is ever bypassed. Saved books are always served. Override with DAILY_NEW_BOOK_LIMIT.
const DAILY_NEW_BOOK_LIMIT = Number(process.env.DAILY_NEW_BOOK_LIMIT) || 300;

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send the book as JSON." }, { status: 400 });
  }
  const parsedBook = BookInputSchema.safeParse(body);
  if (!parsedBook.success) return Response.json({ error: "A book title is required." }, { status: 400 });
  const book = parsedBook.data;

  const key = bookKey(book.title, book.authors);
  // Count the check for this phone (random ID from the app; nothing about the parent or child).
  const deviceId = cleanDeviceId((body as { deviceId?: unknown }).deviceId);
  const count = (result: ScanResult) => deviceId ? recordScan({ device_id: deviceId, book_key: key, title: book.title, author: book.authors[0] || "", result }) : Promise.resolve();
  const cached = await getCachedAnalysis(key);
  // Saved results get the same tidying as new ones (ratings that agree, a plain age range).
  if (cached) {
    await count("saved");
    return Response.json(normalizeAnalysis(cached), { headers: { "X-PageClarity-Cache": "hit" } });
  }

  // The phone has used its monthly allowance of new books (testing limit, counted on the phone):
  // books already in the library above are still served, new ones are not analyzed.
  if ((body as { savedOnly?: unknown }).savedOnly === true) {
    await count("limit");
    return Response.json({ code: "phone_limit", error: "You’ve checked this month’s limit of new books on this phone. Books other parents have already checked still work, and your limit resets next month." }, { status: 429 });
  }

  // Only new books cost money, so only they need the human check and the daily ceiling.
  const humanToken = (body as { humanToken?: unknown }).humanToken;
  if (!(await verifyHuman(typeof humanToken === "string" ? humanToken : undefined))) {
    return Response.json({ error: "We couldn’t confirm this request came from the app. Please try again." }, { status: 403 });
  }
  if ((await countLiveAnalyses(24)) >= DAILY_NEW_BOOK_LIMIT) {
    console.error(`daily new-book limit (${DAILY_NEW_BOOK_LIMIT}) reached`);
    return Response.json({ error: "We’ve reached today’s limit for analyzing new books. Books already in our library still work. Please try this one again tomorrow." }, { status: 429 });
  }

  try {
    // Free background (library subjects, Wikipedia) for books seen for the first time.
    const context = await getBookContext(book);
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(AnalysisSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: analysisUserMessage(book, context) }],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return Response.json({ error: "We couldn't analyze this book right now." }, { status: 502 });
    }

    const analysis = normalizeAnalysis(response.parsed_output);
    // Shared with every parent only when a catalog or encyclopedia confirms the book exists;
    // otherwise only this request gets the result (it can't be used to plant a fake result).
    if (context.confirmed) {
      await saveAnalyses([{ book_key: key, title: book.title, author: book.authors[0] || "", isbn: book.isbn, analysis, model: response.model, source: "live" }]);
    } else {
      console.warn(`not saved (book not confirmed by a catalog): ${key}`);
    }
    await count(context.confirmed ? "new" : "not_saved");
    return Response.json(analysis, { headers: { "X-PageClarity-Cache": "miss" } });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return Response.json({ error: "Too many requests. Try again in a minute." }, { status: 429 });
    }
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("ANTHROPIC_API_KEY is missing or invalid");
      return Response.json({ error: "Analysis isn't set up yet." }, { status: 500 });
    }
    console.error("analyze failed", error);
    return Response.json({ error: "We couldn't analyze this book right now." }, { status: 502 });
  }
}

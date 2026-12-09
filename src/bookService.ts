// Book lookup (Google Books, then Open Library) and AI analysis via /api/*.

export type Book = {
  title: string;
  authors: string[];
  isbn?: string;
  year?: string;
  publisher?: string;
  description?: string;
  coverUrl?: string;
  categories?: string[]; // Google Books subject categories
};

export type CategoryResult = {
  name: string;
  status: "None" | "Mild" | "Present" | "Moderate" | "Strong";
  presence: string;
  intensity: string;
  context: string;
};

export type Analysis = {
  known: boolean;
  confidence: "high" | "medium" | "low";
  summary: string;
  ageRange: string;
  categories: CategoryResult[];
  conversationStarters: string[];
};

// Lets a static preview call a deployed API, e.g. VITE_API_BASE=https://pageclarity.vercel.app
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") ?? "";

export const cleanIsbn = (value: string) => value.replace(/[^0-9Xx]/g, "").toUpperCase();
export const isIsbn = (value: string) => /^(97[89]\d{10}|\d{9}[\dX])$/.test(cleanIsbn(value));

// Optional: a browser-restricted Google Books API key raises the free lookup quota.
const GOOGLE_BOOKS_KEY = import.meta.env.VITE_GOOGLE_BOOKS_KEY as string | undefined;

const https = (url?: string) => url?.replace(/^http:/, "https:");

async function getJson(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Lookup failed (${response.status})`);
  return response.json();
}

type GoogleVolume = {
  volumeInfo?: {
    title?: string; subtitle?: string; authors?: string[]; categories?: string[]; publishedDate?: string; publisher?: string; description?: string;
    imageLinks?: { thumbnail?: string; smallThumbnail?: string };
    industryIdentifiers?: { type: string; identifier: string }[];
  };
};

function fromGoogle(item: GoogleVolume): Book | null {
  const info = item.volumeInfo;
  if (!info?.title) return null;
  const ids = info.industryIdentifiers || [];
  return {
    title: info.title, // subtitles are usually edition notes ("Full Color Edition"); leaving them out keeps saved results shared across editions
    authors: info.authors || [],
    isbn: ids.find((id) => id.type === "ISBN_13")?.identifier || ids.find((id) => id.type === "ISBN_10")?.identifier,
    year: info.publishedDate?.slice(0, 4),
    publisher: info.publisher,
    description: info.description?.replace(/<[^>]+>/g, "").slice(0, 4000),
    coverUrl: https(info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail)?.replace("&edge=curl", ""),
    categories: info.categories,
  };
}

// country=US: Google Books refuses requests it can't place geographically (VPNs,
// some mobile carriers) unless a country is given.
async function searchGoogle(query: string): Promise<Book | null> {
  const q = isIsbn(query) ? `isbn:${cleanIsbn(query)}` : query;
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=5&printType=books&country=US${GOOGLE_BOOKS_KEY ? `&key=${GOOGLE_BOOKS_KEY}` : ""}`);
  for (const item of data.items || []) {
    const book = fromGoogle(item);
    if (book) return book;
  }
  return null;
}

async function searchOpenLibrary(query: string): Promise<Book | null> {
  if (isIsbn(query)) {
    const isbn = cleanIsbn(query);
    const data = await getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
    const entry = data[`ISBN:${isbn}`];
    if (!entry?.title) return null;
    return {
      title: entry.title,
      authors: (entry.authors || []).map((author: { name: string }) => author.name),
      isbn,
      year: entry.publish_date?.match(/\d{4}/)?.[0],
      publisher: entry.publishers?.[0]?.name,
      coverUrl: https(entry.cover?.medium),
    };
  }
  const data = await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=1&fields=title,author_name,first_publish_year,isbn,cover_i`);
  const doc = data.docs?.[0];
  if (!doc?.title) return null;
  return {
    title: doc.title,
    authors: doc.author_name || [],
    isbn: doc.isbn?.find((value: string) => value.length === 13) || doc.isbn?.[0],
    year: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
    coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : undefined,
  };
}

// Box sets, study guides and other companion items that aren't the book itself.
const NOT_A_BOOK = /box(ed)? set|\(series\)|\bseries\b.*\d\s*-\s*\d|\bbooks? \d+\s*(-|–|to)\s*\d+|collection|boxset|summary|study guide|quartet|trilogy|omnibus|sparknotes|cliffsnotes|poster|calendar|coloring|colouring|coloriage|trivia|quiz|unofficial|cookbook|workbook|annual \d{4}/i;
const normalTitle = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const normalAuthor = (name = "") => name.toLowerCase().replace(/[^a-z]/g, "");

type OpenLibraryWork = { title?: string; author_name?: string[]; first_publish_year?: number; cover_i?: number; edition_count?: number };

/**
 * Books matching a typed title, for the "Which book?" picker. Uses Open Library's
 * work records, so each book appears once with its best-known cover (not a random
 * edition's), then Google Books if Open Library is unavailable. Throws when neither answers. Books by the main
 * author come first in publication order, so a series reads 1, 2, 3...
 */
export async function searchBooks(query: string, limit = 10): Promise<Book[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  let books: (Book & { editions: number })[] = [];
  let reachedCatalog = false;
  const openLibrary = `https://openlibrary.org/search.json?q=${encodeURIComponent(trimmed)}&limit=30&lang=en&fields=title,author_name,first_publish_year,cover_i,edition_count`;
  try {
    const data = await getJson(openLibrary).catch(() => getJson(openLibrary)); // one retry
    reachedCatalog = true;
    books = ((data.docs || []) as OpenLibraryWork[])
      .filter((doc) => doc.title && doc.author_name?.length)
      .map((doc) => ({
        title: doc.title!,
        authors: doc.author_name!.slice(0, 3),
        year: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : undefined,
        editions: doc.edition_count || 1,
      }));
  } catch {
    // Open Library unavailable: use Google Books below.
  }
  if (!books.length) {
    try {
      const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(trimmed)}&maxResults=20&printType=books&langRestrict=en&country=US${GOOGLE_BOOKS_KEY ? `&key=${GOOGLE_BOOKS_KEY}` : ""}`);
      reachedCatalog = true;
      books = ((data.items || []) as GoogleVolume[]).map(fromGoogle).filter((book): book is Book => Boolean(book?.authors.length)).map((book) => ({ ...book, editions: 1 }));
    } catch {
      // Google unavailable too.
    }
  }
  // Neither catalog answered: let the caller fall back to a direct lookup instead of saying "no match".
  if (!reachedCatalog) throw new Error("Book catalogs unreachable");
  // Drop companion items, and one-off records when there are well-known books to show.
  let candidates = books.filter((book) => !NOT_A_BOOK.test(book.title));
  const mostEditions = Math.max(0, ...candidates.map((book) => book.editions));
  // Well-known books have many editions; one-offs (posters, music scores, fan guides) have few.
  const minimumEditions = Math.max(1, Math.min(20, Math.round(mostEditions * 0.05)));
  candidates = candidates.filter((book) => book.editions >= minimumEditions);
  // One entry per title and author.
  const seen = new Set<string>();
  candidates = candidates.filter((book) => {
    const key = `${normalTitle(book.title)}|${normalAuthor(book.authors[0])}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
  const mainAuthor = normalAuthor(candidates[0]?.authors[0]);
  const byYear = (a: Book, b: Book) => Number(a.year || 9999) - Number(b.year || 9999);
  const sorted = [
    ...candidates.filter((book) => normalAuthor(book.authors[0]) === mainAuthor).sort(byYear),
    ...candidates.filter((book) => normalAuthor(book.authors[0]) !== mainAuthor),
  ];
  return sorted.map(({ editions: _editions, ...book }) => book);
}

/** Finds a book by ISBN or by "title author" text. Returns null when nothing matches. */
export async function lookupBook(query: string): Promise<Book | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;
  try {
    const book = await searchGoogle(trimmed);
    if (book) return book;
  } catch {
    // Google Books unavailable or rate limited: fall through to Open Library.
  }
  return searchOpenLibrary(trimmed);
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || "The analysis service isn't reachable.");
  return data as T;
}

// ----- Per-phone allowance (testing phase) -----
// Each phone may trigger this many analyses of books nobody has checked before per month,
// at most about $1 of AI at roughly $0.05-0.10 each. Books already in the library don't count and always load.
// Counted on the phone only, so clearing the browser resets it; real per-account limits need sign-in.
export const MONTHLY_NEW_BOOK_LIMIT = 10;
const USAGE_KEY = "pageclarity-usage";

// The app owner's phone gets a bigger allowance for testing, unlocked once with a private link
// (?owner=<code>). Only the code's SHA-256 is here, since the repository is public.
// The owner is warned at about $5 (counting a new book as 10 cents, on the high side).
const OWNER_KEY = "pageclarity-owner";
const OWNER_CODE_SHA256 = "ae13e01661ad59afae6944f17983bac0ab15184d393ac5311b9272cabfe7062d";
export const OWNER_NEW_BOOK_LIMIT = 100;
export const OWNER_WARN_AT = 50;
export const COST_PER_NEW_BOOK = 0.1;
export const isOwnerPhone = () => { try { return window.localStorage.getItem(OWNER_KEY) === OWNER_CODE_SHA256; } catch { return false; } };

/** Unlocks the owner allowance when the page was opened with the right ?owner= code. */
export async function unlockOwnerFromUrl(): Promise<boolean> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("owner");
  if (!code) return false;
  url.searchParams.delete("owner");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hex !== OWNER_CODE_SHA256) return false;
    window.localStorage.setItem(OWNER_KEY, hex);
    return true;
  } catch {
    return false;
  }
}
const thisMonth = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`; };

/** New-book analyses this phone has triggered this month. */
export function getMonthlyUsage(): { newBooks: number; limit: number } {
  try {
    const saved = JSON.parse(window.localStorage.getItem(USAGE_KEY) || "null");
    return { newBooks: saved?.month === thisMonth() ? Number(saved.newBooks) || 0 : 0, limit: isOwnerPhone() ? OWNER_NEW_BOOK_LIMIT : MONTHLY_NEW_BOOK_LIMIT };
  } catch {
    return { newBooks: 0, limit: isOwnerPhone() ? OWNER_NEW_BOOK_LIMIT : MONTHLY_NEW_BOOK_LIMIT };
  }
}
function countNewBook() {
  try {
    const newBooks = getMonthlyUsage().newBooks + 1;
    window.localStorage.setItem(USAGE_KEY, JSON.stringify({ month: thisMonth(), newBooks }));
    if (isOwnerPhone() && newBooks === OWNER_WARN_AT) {
      window.setTimeout(() => window.alert(`Heads up: this phone has checked ${newBooks} new books this month, about $${(newBooks * COST_PER_NEW_BOOK).toFixed(0)} of AI at most. You can keep going up to ${OWNER_NEW_BOOK_LIMIT}.`), 1500);
    }
  } catch {
    // Storage blocked: the server's daily limit still applies.
  }
}

// A random ID for this phone, sent with book checks so the number of books checked per phone
// can be counted. It says nothing about the parent or child; deleting the app's data makes a new one.
const DEVICE_KEY = "pageclarity-device";
export function getDeviceId(): string | undefined {
  try {
    let id = window.localStorage.getItem(DEVICE_KEY);
    if (!id && typeof crypto?.randomUUID === "function") {
      id = crypto.randomUUID();
      window.localStorage.setItem(DEVICE_KEY, id);
    }
    return id || undefined;
  } catch {
    return undefined;
  }
}

export async function analyzeBook(book: Book, humanToken?: string | null): Promise<Analysis> {
  const { coverUrl: _cover, categories: _categories, ...details } = book;
  const usage = getMonthlyUsage();
  // Over the allowance: ask only for a saved result (the server won't start a new analysis).
  const savedOnly = usage.newBooks >= usage.limit;
  const response = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...details, humanToken: humanToken || undefined, savedOnly: savedOnly || undefined, deviceId: getDeviceId() }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || "The analysis service isn't reachable.");
  if (response.headers.get("X-PageClarity-Cache") === "miss") countNewBook();
  return data as Analysis;
}

export function identifyCover(jpegBase64: string, humanToken?: string | null): Promise<{ found: boolean; title: string; author: string }> {
  return postJson("/api/identify-cover", { image: jpegBase64, humanToken: humanToken || undefined });
}

export type ReportReason = "too_high" | "too_low" | "wrong_details" | "missing";

/** Sends a parent's report that a result looks wrong. It never changes the result by itself. */
export function reportAnalysis(book: Book, category: string, reason: ReportReason, note: string, humanToken?: string | null): Promise<{ ok: boolean }> {
  return postJson("/api/report", { title: book.title, authors: book.authors, category, reason, note: note.trim() || undefined, humanToken: humanToken || undefined });
}

// ----- Free cross-check against library subject tags -----

/** Library subject tags for a book (Open Library, plus Google Books categories). Free; empty on failure. */
export async function getSubjectTags(book: Book): Promise<string[]> {
  const fields = "fields=subject&limit=1";
  const url = book.isbn
    ? `https://openlibrary.org/search.json?q=isbn:${encodeURIComponent(book.isbn)}&${fields}`
    : `https://openlibrary.org/search.json?title=${encodeURIComponent(book.title)}${book.authors[0] ? `&author=${encodeURIComponent(book.authors[0])}` : ""}&${fields}`;
  let subjects: string[] = [];
  try {
    subjects = (await getJson(url)).docs?.[0]?.subject || [];
  } catch {
    // Open Library unavailable: use Google's categories only.
  }
  return [...new Set([...(book.categories || []), ...subjects])];
}

// Tags that clearly point to a category. Word boundaries stop partial matches ("war" does not match "award").
const TAG_PATTERNS: Record<string, RegExp> = {
  "LGBTQ+ Themes": /\b(lgbt\w*|gay|lesbians?|bisexual\w*|transgender\w*|queer|same-sex|homosexual\w*|gender identity|non-?binary)\b/i,
  "Sexual Content": /\b(sex|sexual\w*|erotic\w*|rape|teenage pregnancy)\b/i,
  "Substance Use": /\b(drugs?|alcohol\w*|substance abuse|addiction|drinking|smoking|marijuana)\b/i,
  "Violence": /\b(violence|murder\w*|killing|war|warfare|battles?|shootings?|genocide|holocaust|torture)\b/i,
  "Mature Themes": /\b(death|dying|grief|suicide|self-harm|depression|racism|divorce|bullying|abuse|mental illness|slavery)\b/i,
};

export type TagMismatch = { category: string; tags: string[] };

/** Categories the analysis rated "None" although the book's library tags mention them. */
export function findTagMismatches(tags: string[], analysis: Analysis): TagMismatch[] {
  return analysis.categories.flatMap((item) => {
    const pattern = TAG_PATTERNS[item.name];
    if (!pattern || item.status !== "None") return [];
    const matching = tags.filter((tag) => pattern.test(tag));
    return matching.length ? [{ category: item.name, tags: matching.slice(0, 2) }] : [];
  });
}

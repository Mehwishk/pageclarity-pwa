// Free background on a book, gathered before it is analyzed for the first time:
// library subject headings (Open Library) and the plot / themes / controversy
// sections of its Wikipedia article. Both are free public APIs. Every lookup has a
// short timeout and failures are ignored: the analysis just has less to go on.

const USER_AGENT = "PageClarity/0.1 (https://pageclarity-pwa.vercel.app; children's book content guide)";
const TIMEOUT_MS = 5000;

// confirmed: a library catalog or encyclopedia knows this exact book (title, and author where given).
// Only confirmed books are saved to the shared library, so a made-up title or a fake description
// sent to the API can't end up in every parent's results.
export type BookContext = { subjects: string[]; encyclopedia?: string; confirmed: boolean };

async function getJson(url: string, retry = true): Promise<any> {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  // Asked to slow down: wait a moment and try once more.
  if (response.status === 429 && retry) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return getJson(url, false);
  }
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

const plain = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const mainTitle = (title: string) => plain(title.split(/[(\[:]/)[0]).replace(/^(the|a|an) /, "");
const lastName = (author?: string) => plain((author || "").includes(",") ? (author || "").split(",")[0] : (author || "").split(/\s+/).pop() || "");

/** Library subject headings, e.g. "Gay parents", "Death -- Juvenile fiction", and whether Open Library has this book. */
export async function getSubjects(book: { title: string; authors: string[]; isbn?: string }): Promise<{ subjects: string[]; found: boolean }> {
  const fields = "fields=subject,title,author_name&limit=1";
  const url = book.isbn
    ? `https://openlibrary.org/search.json?q=isbn:${encodeURIComponent(book.isbn)}&${fields}`
    : `https://openlibrary.org/search.json?title=${encodeURIComponent(book.title)}${book.authors[0] ? `&author=${encodeURIComponent(book.authors[0])}` : ""}&${fields}`;
  try {
    const data = await getJson(url);
    const doc = data.docs?.[0];
    const subjects: string[] = doc?.subject || [];
    const title = mainTitle(book.title);
    const author = lastName(book.authors[0]);
    const docTitle = mainTitle(doc?.title || "");
    const found = Boolean(doc) && Boolean(title) && (docTitle === title || docTitle.startsWith(`${title} `) || title.startsWith(`${docTitle} `))
      && (!author || ((doc.author_name || []) as string[]).some((name) => plain(name).includes(author)));
    // Long lists are mostly reading-level and award tags; keep the first 60, deduplicated.
    return { subjects: [...new Set(subjects.map((subject) => subject.trim()).filter(Boolean))].slice(0, 60), found };
  } catch {
    return { subjects: [], found: false };
  }
}

// Sections that describe the story or discuss its content.
const USEFUL_SECTION = /plot|summary|synopsis|premise|story|content|themes?|analysis|controvers|censor|challeng|ban/i;
const MAX_ENCYCLOPEDIA_CHARS = 6000;

/**
 * The Wikipedia article about this book, cut down to its introduction and the
 * sections about the story, themes and any controversy. Undefined when there is
 * no article that is clearly about this book (title and author must both match).
 */
export async function getEncyclopedia(book: { title: string; authors: string[] }): Promise<string | undefined> {
  const title = mainTitle(book.title);
  const author = lastName(book.authors[0]);
  if (!title) return undefined;
  try {
    const api = "https://en.wikipedia.org/w/api.php?format=json&action=query";
    const search = await getJson(`${api}&list=search&srlimit=5&srsearch=${encodeURIComponent(`${book.title} ${book.authors[0] || ""} book`)}`);
    // Articles named exactly after the book ("The Giver", "Wonder (Palacio novel)") before
    // ones that only contain the title ("The Giver Quartet").
    const candidates = ((search.query?.search || []) as { title: string }[])
      .filter((result) => plain(result.title).includes(title))
      .sort((a, b) => Number(mainTitle(b.title) === title) - Number(mainTitle(a.title) === title));
    for (const result of candidates) {
      const page = await getJson(`${api}&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&titles=${encodeURIComponent(result.title)}`);
      const text: string = (Object.values(page.query?.pages || {})[0] as { extract?: string } | undefined)?.extract || "";
      const [intro, ...rest] = text.split(/\n(?=== )/);
      // The introduction must name the author, or this is a different work with the same title.
      if (!intro || (author && !plain(intro).includes(author))) continue;
      const sections = rest.filter((section) => USEFUL_SECTION.test(section.split("\n")[0]));
      return [intro.slice(0, 1200), ...sections].join("\n\n").replace(/\n{3,}/g, "\n\n").slice(0, MAX_ENCYCLOPEDIA_CHARS).trim();
    }
  } catch (error) {
    // Wikipedia unavailable: analyze without it.
    if (process.env.DEBUG_CONTEXT) console.error("encyclopedia lookup failed", error);
  }
  return undefined;
}

export async function getBookContext(book: { title: string; authors: string[]; isbn?: string }): Promise<BookContext> {
  const [catalog, encyclopedia] = await Promise.all([getSubjects(book), getEncyclopedia(book)]);
  return { subjects: catalog.subjects, encyclopedia, confirmed: catalog.found || Boolean(encyclopedia) };
}

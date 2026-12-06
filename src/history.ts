// Books this device has looked up, kept in localStorage only (nothing about the
// child or parent leaves the phone). Each entry keeps its analysis, so opening a
// book from History or comparing it never calls the analysis service again.
import type { Analysis, Book } from "./bookService";

const HISTORY_KEY = "pageclarity-history";
const COMPARE_KEY = "pageclarity-compare";
const MAX_HISTORY = 50;
export const MAX_COMPARE = 3;

export type HistoryEntry = { key: string; book: Book; analysis: Analysis; savedAt: number };

// Same book, any edition: title + first author, ignoring case and punctuation.
export const entryKey = (book: Book) =>
  `${book.title} ${book.authors[0] || ""}`.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(window.localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: history is a convenience, so carry on without it.
  }
};

export function getHistory(): HistoryEntry[] {
  const entries = read<HistoryEntry[]>(HISTORY_KEY, []);
  return Array.isArray(entries) ? entries.filter((entry) => entry?.book?.title && entry.analysis?.categories) : [];
}

/** Newest first; looking a book up again moves it to the top. */
export function saveToHistory(book: Book, analysis: Analysis) {
  const key = entryKey(book);
  const rest = getHistory().filter((entry) => entry.key !== key);
  write(HISTORY_KEY, [{ key, book, analysis, savedAt: Date.now() }, ...rest].slice(0, MAX_HISTORY));
}

export function removeFromHistory(key: string) {
  write(HISTORY_KEY, getHistory().filter((entry) => entry.key !== key));
  removeFromCompare(key);
}

/** Books in the compare tray, in the order they were added (only ones still in History). */
export function getCompareEntries(): HistoryEntry[] {
  const keys = read<string[]>(COMPARE_KEY, []);
  const history = getHistory();
  return (Array.isArray(keys) ? keys : []).map((key) => history.find((entry) => entry.key === key)).filter((entry): entry is HistoryEntry => Boolean(entry));
}

/** Adds a book to the tray. With a full tray, the oldest book makes room. */
export function addToCompare(key: string) {
  const keys = getCompareEntries().map((entry) => entry.key).filter((item) => item !== key);
  write(COMPARE_KEY, [...keys, key].slice(-MAX_COMPARE));
}

export function removeFromCompare(key: string) {
  write(COMPARE_KEY, getCompareEntries().map((entry) => entry.key).filter((item) => item !== key));
}

export function clearHistory() {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
    window.localStorage.removeItem(COMPARE_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** "Today", "Yesterday", or "May 18". */
export function savedLabel(savedAt: number) {
  const day = (time: number) => new Date(time).toDateString();
  if (day(savedAt) === day(Date.now())) return "Today";
  if (day(savedAt) === day(Date.now() - 86400000)) return "Yesterday";
  return new Date(savedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

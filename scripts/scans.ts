// How many books are checked from each phone (table scan_events). Free, no AI calls.
//
//   npm run scans            totals, repeat use by week, every phone, and the most-checked books
//
// A "phone" is the random ID the app makes on each phone or browser; it isn't linked to a
// name or email. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { listScans } from "../api/_lib/cache.js";

const day = (iso: string) => iso.slice(0, 10);
const since = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

async function main() {
  const scans = await listScans();
  if (!scans.length) {
    console.log("No book checks recorded yet.");
    return;
  }
  const phones = new Map<string, { checks: number; newBooks: number; books: Set<string>; first: string; last: string }>();
  const books = new Map<string, { title: string; author: string; checks: number; phones: Set<string> }>();
  for (const scan of scans) {
    const phone = phones.get(scan.device_id) ?? { checks: 0, newBooks: 0, books: new Set(), first: scan.created_at, last: scan.created_at };
    phone.checks += 1;
    if (scan.result === "new" || scan.result === "not_saved") phone.newBooks += 1;
    phone.books.add(scan.book_key);
    if (scan.created_at < phone.first) phone.first = scan.created_at;
    if (scan.created_at > phone.last) phone.last = scan.created_at;
    phones.set(scan.device_id, phone);
    const book = books.get(scan.book_key) ?? { title: scan.title, author: scan.author, checks: 0, phones: new Set() };
    book.checks += 1;
    book.phones.add(scan.device_id);
    books.set(scan.book_key, book);
  }
  const recent = (days: number) => scans.filter((scan) => scan.created_at >= since(days));
  const activePhones = (days: number) => new Set(recent(days).map((scan) => scan.device_id)).size;
  const newCount = scans.filter((scan) => scan.result === "new" || scan.result === "not_saved").length;

  console.log(`Book checks: ${scans.length} from ${phones.size} phone(s) (${newCount} were new books that needed the AI).`);
  console.log(`Last 7 days: ${recent(7).length} checks from ${activePhones(7)} phone(s). Last 30 days: ${recent(30).length} checks from ${activePhones(30)} phone(s).`);
  console.log(`Turned away (phone over its monthly limit): ${scans.filter((scan) => scan.result === "limit").length}.\n`);

  // Repeat use, week by week (weeks start on Monday, UTC). "Returning" = the phone also checked a book in an earlier week.
  const weekOf = (iso: string) => {
    const date = new Date(iso);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  };
  const weeks = new Map<string, Set<string>>();
  for (const scan of scans) {
    const week = weekOf(scan.created_at);
    weeks.set(week, (weeks.get(week) ?? new Set()).add(scan.device_id));
  }
  const firstWeek = new Map<string, string>();
  for (const [id, phone] of phones) firstWeek.set(id, weekOf(phone.first));
  const activeWeeks = new Map<string, number>();
  for (const ids of weeks.values()) for (const id of ids) activeWeeks.set(id, (activeWeeks.get(id) ?? 0) + 1);
  const repeatPhones = [...activeWeeks.values()].filter((count) => count >= 2).length;
  console.log("Repeat use by week (the number to watch: do parents come back?):");
  console.log("  week of     active  new  returning");
  for (const week of [...weeks.keys()].sort().slice(-12)) {
    const ids = [...weeks.get(week)!];
    const fresh = ids.filter((id) => firstWeek.get(id) === week).length;
    console.log(`  ${week}  ${String(ids.length).padStart(6)}  ${String(fresh).padStart(3)}  ${String(ids.length - fresh).padStart(9)}`);
  }
  console.log(`Phones that came back in 2 or more different weeks: ${repeatPhones} of ${phones.size} (${Math.round((repeatPhones / phones.size) * 100)}%).\n`);

  console.log("Per phone (most checks first):");
  console.log("  phone     checks  books  new  first seen  last seen");
  for (const [id, phone] of [...phones].sort((a, b) => b[1].checks - a[1].checks)) {
    console.log(`  ${id.slice(0, 8)}  ${String(phone.checks).padStart(6)}  ${String(phone.books.size).padStart(5)}  ${String(phone.newBooks).padStart(3)}  ${day(phone.first)}  ${day(phone.last)}`);
  }

  console.log("\nMost-checked books:");
  for (const book of [...books.values()].sort((a, b) => b.phones.size - a.phones.size || b.checks - a.checks).slice(0, 20)) {
    console.log(`  ${book.phones.size} phone(s), ${book.checks} check(s): ${book.title}${book.author ? ` (${book.author})` : ""}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

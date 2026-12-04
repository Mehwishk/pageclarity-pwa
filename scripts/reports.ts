// Lists parent reports, grouped by book and category, most-reported first.
//
//   npm run reports            all reported books
//   npm run reports -- 3       only where at least 3 reports agree (same book, category and reason)
//
// A single report is one parent's view. Look for several reports agreeing on the
// same thing before re-checking a book. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { listReports } from "../api/_lib/cache.js";

const reasonText: Record<string, string> = {
  too_high: "rated too high",
  too_low: "rated too low",
  wrong_details: "description is wrong",
  missing: "something is missing",
};

async function main() {
  const minimum = Number(process.argv[2] || 1);
  const reports = await listReports();
  type Group = { title: string; author: string; category: string; reason: string; count: number; notes: string[] };
  const groups = new Map<string, Group>();
  for (const report of reports) {
    const id = `${report.book_key}|${report.category}|${report.reason}`;
    const group = groups.get(id) ?? { title: report.title, author: report.author, category: report.category, reason: report.reason, count: 0, notes: [] };
    group.count += 1;
    if (report.note) group.notes.push(report.note);
    groups.set(id, group);
  }
  const shown = [...groups.values()].filter((group) => group.count >= minimum).sort((a, b) => b.count - a.count);
  console.log(`${reports.length} reports in total. ${shown.length} groups with at least ${minimum} matching report(s):\n`);
  for (const group of shown) {
    console.log(`${group.count} × ${group.title}${group.author ? ` (${group.author})` : ""} — ${group.category}: ${reasonText[group.reason] || group.reason}`);
    for (const note of group.notes.slice(0, 5)) console.log(`     "${note}"`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

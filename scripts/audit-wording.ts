// Free wording check of saved analyses (no AI calls). Looks for outdated or
// judgmental language (around LGBTQ+ content, and words like "objectionable" anywhere),
// and for ratings that rest on a guess, in results saved before those rules were added.
//
//   npm run audit-wording            list the analyses that need a second look
//   npm run audit-wording -- --redo  also delete them, so they are analyzed again
//                                    (by `npm run library -- run`, or at the next scan)
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { deleteAnalyses, listAnalyses } from "../api/_lib/cache.js";
import type { Analysis } from "../api/_lib/claude.js";

type Rule = { label: string; pattern: RegExp; lgbtqOnly?: boolean };

const RULES: Rule[] = [
  { label: "outdated term", pattern: /\bhomosexual(s|ity)?\b|\btranssexual\b|\btransgendered\b|\bsexual preference\b|\bsame-sex attraction\b/i },
  { label: "loaded phrase", pattern: /\b(gay|homosexual|alternative|lgbtq?\+?|transgender) (lifestyle|agenda)\b|\blifestyle choice\b/i },
  { label: "implies other families aren't normal", pattern: /\b(normal|traditional|natural) (family|families|couple|relationship|marriage)\b/i },
  { label: "frames LGBTQ+ as promotion", pattern: /\b(promot|push|normaliz|endors|advocat)\w* (of )?(homosexual|gay|lesbian|lgbtq?\+?|transgender|same-sex|gender)/i },
  { label: "judgmental word", pattern: /\b(inappropriate|objectionable|immoral|sinful|unnatural|deviant|controversial|troubling|concerning|explicit)\b/i, lgbtqOnly: true },
  { label: "treats LGBTQ+ content as sexual", pattern: /\bsexual\b(?! orientation)/i, lgbtqOnly: true },
  // Anywhere: words that judge content instead of describing it (see JUDGMENT_WORDS in api/_lib/ratingGuide.ts).
  // "clean" and "safe" only in their judging sense ("a clean read", "safe for kids"), not in the plot.
  { label: "judges the content", pattern: /\b(objectionable|inappropriate|wholesome)\b|\b(concerning|troubling) (content|material|themes?|scenes?|elements?)\b|\bclean (read|book|story|language|content|romance)\b|\bsafe for\b/i },
];

type Finding = { key: string; title: string; author: string; where: string; label: string; excerpt: string };

function excerpt(text: string, match: RegExpMatchArray): string {
  const start = Math.max(0, (match.index ?? 0) - 50);
  return `${start > 0 ? "…" : ""}${text.slice(start, (match.index ?? 0) + match[0].length + 50).trim()}…`;
}

export function check(key: string, title: string, author: string, analysis: Analysis): Finding[] {
  const lgbtq = analysis.categories.find((item) => item.name === "LGBTQ+ Themes");
  const sexualStatus = analysis.categories.find((item) => item.name === "Sexual Content")?.status;
  const texts: { where: string; text: string; isLgbtq: boolean }[] = [
    { where: "summary", text: analysis.summary, isLgbtq: false },
    ...analysis.categories.map((item) => ({ where: item.name, text: item.context, isLgbtq: item.name === "LGBTQ+ Themes" })),
    ...analysis.conversationStarters.map((text, index) => ({ where: `conversation starter ${index + 1}`, text, isLgbtq: false })),
  ];
  const findings: Finding[] = [];
  for (const { where, text, isLgbtq } of texts) {
    for (const rule of RULES) {
      if (rule.lgbtqOnly && !isLgbtq) continue;
      // "sexual" is fine in the LGBTQ+ note when the book really has sexual content.
      if (rule.label === "treats LGBTQ+ content as sexual" && sexualStatus && sexualStatus !== "None" && sexualStatus !== "Mild") continue;
      const match = text.match(rule.pattern);
      // "without explicit content" / "nothing explicit" says the opposite of judging.
      if (match && (rule.label === "judgmental word" || rule.label === "judges the content") && /\b(without|no|not|nothing|never)\s+(\w+\s+)?$/i.test(text.slice(0, match.index))) continue;
      if (match) findings.push({ key, title, author, where, label: rule.label, excerpt: excerpt(text, match) });
    }
  }
  // A rating above None that rests on a guess ("may mention", "might include") rather than on the book.
  for (const item of analysis.categories) {
    // Only hedges about what is in the book ("may mention", "might include"), not about how a
    // reader may feel ("may frighten sensitive readers"), which describes content that is there.
    const match = item.status !== "None" ? item.context.match(/\b(may|might|could|possibly|perhaps)\s+(briefly\s+|also\s+|occasionally\s+)?(mention|include|contain|show|feature|reference|depict|appear|have|be\s+(shown|mentioned|present|included|referenced|depicted|implied))\b/i) : null;
    if (match) findings.push({ key, title, author, where: item.name, label: `rated ${item.status} on a guess`, excerpt: excerpt(item.context, match) });
  }
  // Rated as if being LGBTQ+ were intense content when it only appears briefly.
  if (lgbtq && lgbtq.intensity === "Intense" && (lgbtq.presence === "Brief" || lgbtq.presence === "Occasional")) {
    findings.push({ key, title, author, where: "LGBTQ+ Themes", label: "intensity 'Intense' for a brief presence", excerpt: lgbtq.context });
  }
  return findings;
}

async function main() {
  const redo = process.argv.includes("--redo");
  const rows = await listAnalyses();
  const findings = rows.flatMap((row) => check(row.book_key, row.title, row.author || "", row.analysis));
  const books = [...new Set(findings.map((item) => item.key))];
  console.log(`Checked ${rows.length} saved analyses. ${books.length} need a second look (${findings.length} findings).\n`);
  for (const key of books) {
    const items = findings.filter((item) => item.key === key);
    console.log(`${items[0].title}${items[0].author ? ` (${items[0].author})` : ""}`);
    for (const item of items) console.log(`   ${item.where} · ${item.label}: ${item.excerpt}`);
  }
  if (redo && books.length) {
    await deleteAnalyses(books);
    console.log(`\nRemoved ${books.length} analyses. Run "Build book library" to redo the ones in the book list (about half a cent to a cent each); the others are redone the next time someone scans them.`);
  } else if (books.length) {
    console.log(`\nNothing was changed. Run again with --redo to have these analyzed again under the new wording rules.`);
  }
}

// Run only when started as a script (so the checks can be imported for testing).
if (process.argv[1]?.includes("audit-wording")) main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

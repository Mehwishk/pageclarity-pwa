// A child's age, kept on this device only. A profile stores the age the parent picked and the
// date it was saved; the app adds a year on each anniversary of that date, so "8" saved today
// reads 9 next year. Older profiles stored a band such as "7–8 years"; they become its lower number.

export type AgedProfile = { age?: string; ageYears?: number; ageSetOn?: string };

export const MIN_AGE = 0;
export const MAX_AGE = 18;

/** School grades and the age a child usually is at the start of that year (US). */
export const GRADES: { label: string; short: string; age: number }[] = [
  { label: "Pre-K", short: "Pre-K", age: 4 },
  { label: "Kindergarten", short: "K", age: 5 },
  ...Array.from({ length: 12 }, (_, index) => {
    const grade = index + 1;
    const suffix = grade === 1 ? "st" : grade === 2 ? "nd" : grade === 3 ? "rd" : "th";
    return { label: `${grade}${suffix} grade`, short: `${grade}${suffix}`, age: grade + 5 };
  }),
];

const today = () => new Date().toISOString().slice(0, 10);

/** Whole years from a saved date (YYYY-MM-DD) to now. */
function yearsSince(date: string, now = new Date()): number {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return 0;
  let years = now.getFullYear() - year;
  if (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day)) years -= 1;
  return Math.max(0, years);
}

/** First number in an old age band: "7–8 years" -> 7. */
function legacyAge(text?: string): number | null {
  const found = text?.match(/\d+/);
  return found ? Number(found[0]) : null;
}

/** The child's age today, or null when no age is known. */
export function currentAge(profile?: AgedProfile | null): number | null {
  if (!profile) return null;
  if (typeof profile.ageYears === "number") {
    return Math.min(MAX_AGE + 5, profile.ageYears + (profile.ageSetOn ? yearsSince(profile.ageSetOn) : 0));
  }
  return legacyAge(profile.age);
}

export function ageLabel(profile?: AgedProfile | null): string {
  const age = currentAge(profile);
  return age === null ? "Age not set" : `Age ${age}`;
}

/** The profile with a new age, dated today. Drops the old band field. */
export function withAge<T extends AgedProfile>(profile: T, years: number): T {
  const { age: _oldBand, ...rest } = profile;
  return { ...rest, ageYears: years, ageSetOn: today() } as T;
}

/** One-time move of saved profiles from age bands to age + date. Safe to run on every start. */
export function migrateProfileAges(): void {
  try {
    const stored = window.localStorage.getItem("pageclarity-profiles");
    if (!stored) return;
    const profiles: AgedProfile[] = JSON.parse(stored);
    if (!Array.isArray(profiles) || !profiles.some((item) => typeof item.ageYears !== "number")) return;
    const updated = profiles.map((item) => {
      if (typeof item.ageYears === "number") return item;
      const age = legacyAge(item.age);
      return age === null ? item : withAge(item, age);
    });
    window.localStorage.setItem("pageclarity-profiles", JSON.stringify(updated));
  } catch {
    /* storage unavailable: currentAge still reads old bands */
  }
}

// The scoring guide for each content category: what each level means, with examples.
// Shared by the AI's rules (api/_lib/claude.ts) and the Sources screen in the app, so parents
// see exactly the scale the analysis uses. Data only: no imports, safe for both server and browser.

export type GuideLevel = "Mild" | "Present" | "Moderate" | "Strong";

export const RATING_GUIDE: { category: string; covers: string; levels: Record<GuideLevel, string> }[] = [
  {
    category: "Violence",
    covers: "Physical harm, fighting, death and danger",
    levels: {
      Mild: "Slapstick, threats, scuffles or danger where no one is hurt; a death mentioned off the page",
      Present: "Fights or battles with injuries, creature attacks, a death told without detail",
      Moderate: "Deaths on the page, weapons used against people, injuries described, war scenes",
      Strong: "Graphic or prolonged violence, torture or detailed killing; violence is central to the book",
    },
  },
  {
    category: "Sexual Content",
    covers: "Romance, physical intimacy and sexual material, rated the same for every couple",
    levels: {
      Mild: "Crushes, hand-holding, a kiss",
      Present: "Dating, repeated kissing, romantic tension; sex mentioned but not described",
      Moderate: "A sexual scene that is not explicit, such as making out or a scene that fades to black",
      Strong: "Explicit sex scenes, or sexual assault shown on the page",
    },
  },
  {
    category: "Language",
    covers: "Swearing, insults, crude humor and slurs",
    levels: {
      Mild: "Insults such as \"stupid\" or \"idiot\", words like \"darn\" or \"gosh\", potty humor",
      Present: "Occasional mild swear words such as \"damn\", \"hell\" or \"crap\"",
      Moderate: "Frequent mild swearing, or a strong swear word once or twice",
      Strong: "Frequent strong swearing, sexual language, or slurs",
    },
  },
  {
    category: "Substance Use",
    covers: "Characters using or affected by alcohol, tobacco, vaping or drugs",
    levels: {
      Mild: "Adults drink socially in the background",
      Present: "A character drunk or smoking on the page; an adult's addiction mentioned",
      Moderate: "Teens drink, smoke or use drugs; addiction is a storyline",
      Strong: "Drug use is central, described in detail, or made to look glamorous",
    },
  },
  {
    category: "LGBTQ+ Themes",
    covers: "LGBTQ+ characters, families or relationships, or stories about gender identity",
    levels: {
      Mild: "A passing mention",
      Present: "An LGBTQ+ character or family in the story",
      Moderate: "A significant storyline",
      Strong: "The book's main focus",
    },
  },
  {
    category: "Mature Themes",
    covers: "Grief, abuse, trauma, mental health and other heavy emotional content",
    levels: {
      Mild: "A pet dies, divorce, sadness or fear that resolves, mild teasing",
      Present: "A parent's death or grief, an orphan, ongoing bullying, poverty or illness running through the story",
      Moderate: "Abuse or neglect shown, self-harm, suicidal thoughts, mental illness, racism or war trauma",
      Strong: "Trauma is the book's main focus; suicide, sexual abuse or self-harm shown in detail",
    },
  },
];

/** The guide as plain text for the AI's instructions. */
export function ratingGuideText(): string {
  return RATING_GUIDE.map(({ category, covers, levels }) =>
    `${category} (${covers}):\n` + (Object.keys(levels) as GuideLevel[]).map((level) => `  ${level}: ${levels[level]}`).join("\n"),
  ).join("\n");
}

// Words that judge content instead of describing it. Parents apply their own values, so these
// should not appear in a summary or note. Used by the AI's rules and the saved wording check.
export const JUDGMENT_WORDS = ["objectionable", "inappropriate", "concerning", "troubling", "wholesome", "clean", "safe for"];

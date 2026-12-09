import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { getHumanToken, prepareHumanToken } from "./turnstile";
import { analyzeBook, getMonthlyUsage, isOwnerPhone, unlockOwnerFromUrl, COST_PER_NEW_BOOK, OWNER_WARN_AT, searchBooks, cleanIsbn, identifyCover, isIsbn, lookupBook, type Analysis, type Book, reportAnalysis, type ReportReason, getSubjectTags, findTagMismatches, type TagMismatch } from "./bookService";
import { addToCompare, clearHistory, entryKey, getCompareEntries, getHistory, MAX_COMPARE, removeFromCompare, savedLabel, saveToHistory, type HistoryEntry } from "./history";
import { RATING_GUIDE, type GuideLevel } from "../api/_lib/ratingGuide";
import { ageLabel, currentAge, GRADES, MAX_AGE, MIN_AGE, withAge, type AgedProfile } from "./childAge";
import logoBadge from "./assets/pageclarity-badge.svg";
import logoWordmark from "./assets/pageclarity-wordmark.svg";

type Screen = "home" | "choose" | "guestSetup" | "loading" | "results" | "history" | "settings" | "profile" | "accessibility" | "privacy" | "privacyPolicy" | "sources" | "contact" | "login" | "signup" | "bookstore" | "compare";
// Content presets. Older saved profiles used "Conservative" (now Detailed) and "Moderate" (now Selective).
const presetNames = ["Detailed", "Selective", "Custom"] as const;
const presetDescriptions: Record<string, string> = {
  Detailed: "Highlights any mention in most categories.",
  Selective: "Highlights only what stands out.",
  Custom: "You choose for each category.",
};
const normalizeValuesProfile = (value: string) =>
  value === "Conservative" ? "Detailed" : value === "Moderate" ? "Selective" : (presetNames as readonly string[]).includes(value) ? value : "Selective";
type IconName =
  | "arrow"
  | "book"
  | "check"
  | "chevron"
  | "clock"
  | "flame"
  | "heart"
  | "home"
  | "language"
  | "leaf"
  | "scan"
  | "search"
  | "settings"
  | "share"
  | "sparkle"
  | "trash"
  | "user";

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    arrow: <path d="m15 18-6-6 6-6" />,
    book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    chevron: <path d="m9 18 6-6-6-6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    flame: <path d="M12 22c4 0 7-3 7-7 0-3-2-6-5-9 0 3-2 4-2 4 0-4-2-7-4-8 0 5-3 7-3 12 0 5 3 8 7 8Z" />,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />,
    home: <><path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10M9 20v-6h6v6" /></>,
    language: <><path d="M4 5h7M7.5 3v2M5 9c3 0 5-2 5-4M4 5c0 2 2 4 5 5" /><path d="m13 19 4-10 4 10M14.5 16h5" /></>,
    leaf: <><path d="M11 20A7 7 0 0 1 9 6c5-2 10-1 11-1 0 1 1 7-2 11-2 3-5 4-7 4Z" /><path d="M8 21c1-6 5-9 10-13" /></>,
    scan: <><path d="M3 7V4a1 1 0 0 1 1-1h3M17 3h3a1 1 0 0 1 1 1v3M21 17v3a1 1 0 0 1-1 1h-3M7 21H4a1 1 0 0 1-1-1v-3" /><path d="M7 8v8M10 8v8M14 8v8M17 8v8" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
    share: <><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6" /></>,
    sparkle: <path d="m12 3 1.2 4.2L17 9l-3.8 1.8L12 15l-1.2-4.2L7 9l3.8-1.8L12 3ZM5 15l.7 2.3L8 18l-2.3.7L5 21l-.7-2.3L2 18l2.3-.7L5 15Z" />,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14" /><path d="M10 11v6M14 11v6" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  };

  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function Logo() {
  return (
    <div className="logo">
      <div className="logo-mark" aria-hidden="true">
        <img src={logoBadge} alt="" />
      </div>
      <img className="wordmark wordmark-image" src={logoWordmark} alt="PageClarity" />
    </div>
  );
}

function PrimaryButton({ children, onClick, icon }: { children: ReactNode; onClick?: () => void; icon?: IconName }) {
  return <button className="primary-button" onClick={onClick}>{icon && <Icon name={icon} />}{children}</button>;
}

function Header({ title, onBack, action }: { title: string; onBack?: () => void; action?: ReactNode }) {
  return (
    <header className={`top-bar ${title.length > 18 ? "long-title" : ""}`}>
      {onBack ? <button className="icon-button" onClick={onBack} aria-label="Go back"><Icon name="arrow" /></button> : <div className="icon-spacer" />}
      <strong>{title}</strong>
      {action || <div className="icon-spacer" />}
    </header>
  );
}

// Thin bar at the top of the main screens (it used to sit at the bottom, where it was easy to miss).
// Beta feedback: the Google Form, and the link testers pass on to other parents.
const FEEDBACK_URL = "https://forms.gle/NhP1xP1HM7Yk8knd9";
const SHARE_URL = "https://www.pageclarity.app";

function BetaButtons({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const shareApp = async () => {
    const text = "PageClarity shows what's in a book before your child reads it. Scan the barcode or type the title.";
    if (navigator.share) {
      try { await navigator.share({ title: "PageClarity", text, url: SHARE_URL }); } catch { /* closed the share sheet */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${SHARE_URL}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this link:", SHARE_URL);
    }
  };
  return (
    <section className={`beta-section ${compact ? "compact" : ""}`}>
      {!compact && <div><span className="eyebrow">HELP US IMPROVE</span><h2>You’re testing PageClarity</h2><p>Two minutes of feedback shapes what we build next.</p></div>}
      {compact && <p className="beta-prompt">Was this result helpful? Tell us what you think.</p>}
      <button onClick={() => window.open(FEEDBACK_URL, "_blank", "noopener")}><Icon name="sparkle" size={17} /><span><strong>Share feedback</strong><small>A short form, about 2 minutes</small></span><Icon name="chevron" size={16} /></button>
      <button onClick={shareApp}><Icon name="share" size={17} /><span><strong>{copied ? "Link copied" : "Tell a parent about PageClarity"}</strong><small>{copied ? "Paste it in a message or group chat" : "Share the link with another family"}</small></span><Icon name="chevron" size={16} /></button>
    </section>
  );
}

function TabBar({ active, navigate }: { active?: Screen; navigate: (screen: Screen) => void }) {
  const tabs: { label: string; screen: Screen; icon: IconName }[] = [
    { label: "Home", screen: "home", icon: "home" },
    { label: "History", screen: "history", icon: "clock" },
    { label: "Profile", screen: "settings", icon: "user" },
  ];
  return (
    <nav className="tab-bar" aria-label="Primary navigation">
      {tabs.map((tab) => <button key={tab.label} className={active === tab.screen ? "active" : ""} aria-current={active === tab.screen ? "page" : undefined} onClick={() => navigate(tab.screen)}><Icon name={tab.icon} /><span>{tab.label}</span></button>)}
    </nav>
  );
}

const categories: { name: string; status: string; tone: string; icon: IconName; presence: string; intensity: string; context: string }[] = [
  { name: "Violence", status: "Mild", tone: "mild", icon: "flame", presence: "Brief", intensity: "Gentle", context: "A farm animal is threatened, but no graphic harm is described." },
  { name: "Sexual Content", status: "None", tone: "clear", icon: "heart", presence: "None", intensity: "None", context: "No sexual content was identified in this edition." },
  { name: "Language", status: "None", tone: "clear", icon: "language", presence: "None", intensity: "None", context: "No strong or profane language was identified." },
  { name: "Substance Use", status: "None", tone: "clear", icon: "leaf", presence: "None", intensity: "None", context: "No substance use was identified." },
  { name: "LGBTQ+ Themes", status: "None", tone: "clear", icon: "user", presence: "None", intensity: "None", context: "No LGBTQ+ characters or themes were identified." },
  { name: "Mature Themes", status: "Mild", tone: "mild", icon: "sparkle", presence: "Recurring", intensity: "Gentle", context: "The story includes mortality, grief, and accepting the natural cycle of life." },
];

function Home({ onSearch, onFind, onProfile, onBookstore, onLogin, onSignup, navigate }: { onSearch: (query: string) => void; onFind: (query: string) => void; onProfile: () => void; onBookstore: () => void; onLogin: () => void; onSignup: () => void; navigate: (screen: Screen) => void }) {
  const [query, setQuery] = useState("");
  const submitSearch = (event?: FormEvent) => {
    event?.preventDefault();
    if (query.trim()) onFind(query.trim());
  };
  type ChildProfile = AgedProfile & { id: number; name: string; values: string };
  const [profiles] = useState<ChildProfile[]>(() => {
    try {
      if (window.localStorage.getItem("pageclarity-authenticated") !== "true") return [];
      const stored = window.localStorage.getItem("pageclarity-profiles");
      const parsed = JSON.parse(stored || "[]");
      return stored === null || parsed.length === 0 ? [] : parsed.map((item: ChildProfile) => ({ ...item, values: normalizeValuesProfile(item.values) }));
    } catch {
      return [];
    }
  });
  const [activeId, setActiveId] = useState(() => {
    const stored = window.localStorage.getItem("pageclarity-active-profile");
    return stored !== null ? Number(stored) : profiles[0]?.id || 0;
  });
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const signedIn = window.localStorage.getItem("pageclarity-authenticated") === "true";
  // Signed in: always a child (the last one picked); guest mode is only for signed-out parents or before the first profile.
  const activeChild = profiles.find((item) => item.id === activeId) || profiles[0] || null;
  const switchChild = (id: number) => {
    setActiveId(id);
    window.localStorage.setItem("pageclarity-active-profile", String(id));
    setSwitcherOpen(false);
  };
  return (
    <main className="screen home-screen">
      <header className="home-header">
        <Logo />
        {/* Signed in: the active child as an initial (tap to switch; the name shows in "Reading for" below), or "Add child" before the first profile. */}
        {activeChild ? <button className="active-child-button initial-only" onClick={() => setSwitcherOpen(true)} title={activeChild.name} aria-label={`Switch active child. Currently ${activeChild.name}`}>
          <span className={`child-${Math.max(0, profiles.indexOf(activeChild)) % 3}`}>{activeChild.name.charAt(0).toUpperCase()}</span>
        </button> : signedIn ? <button className="active-child-button" onClick={() => setSwitcherOpen(true)} aria-label="Add a child profile">
          <span><Icon name="user" size={15} /></span><strong>Add child</strong><Icon name="chevron" size={14} />
        </button> : <div className="guest-entry"><div className="active-child-button guest" aria-label="Guest mode"><span><Icon name="user" size={15} /></span><strong>Guest</strong></div><div className="guest-auth-links"><button onClick={onSignup}>Create account</button><i>or</i><button onClick={onLogin}>Log in</button></div></div>}
      </header>
      <TabBar active="home" navigate={navigate} />
      <section className="hero">
        {activeChild
          ? <button className="reading-for" onClick={() => setSwitcherOpen(true)} aria-label={`Reading for ${activeChild.name}. Switch child`}>Reading for <b>{activeChild.name}</b><Icon name="chevron" size={13} /></button>
          : <span className="eyebrow">YOUR FAMILY READING GUIDE</span>}
        <h1>Look beyond<br />the <em>cover.</em></h1>
        <p>Instant context for the stories your child wants to read.</p>
      </section>
      <section className="scan-stage">
        <div className="scan-art" aria-hidden="true">
          <span className="orbit orbit-one" />
          <span className="orbit orbit-two" />
          <div className="standing-book book-one" />
          <div className="standing-book book-two"><span>STORY</span></div>
          <div className="standing-book book-three" />
          <div className="focus-corners" />
        </div>
        <div className="scan-copy">
          <span>RAPID CAMERA SCAN</span>
          <strong>Scan ISBN or cover</strong>
        </div>
        <button className="scan-trigger" onClick={onBookstore} aria-label="Open rapid book scanner"><Icon name="scan" size={23} /></button>
      </section>
      <form className="finder" onSubmit={submitSearch}>
        <Icon name="search" />
        <span><small>Rather type it?</small><input id="book-search" aria-label="Search books" placeholder="Title, author, or ISBN" value={query} onChange={(event) => setQuery(event.target.value)} enterKeyHint="search" /></span>
        <button type="submit" aria-label="Submit search" disabled={!query.trim()}><Icon name="arrow" /></button>
      </form>
      <section className="shelf-section">
        <div className="section-title"><h2>On parents’ shelves</h2><span>Explore</span></div>
        <div className="book-chips">
          <button onClick={() => onSearch("Wonder R. J. Palacio")}><i className="chip-cover wonder">W</i><span><strong>Wonder</strong><small>R. J. Palacio</small></span></button>
          <button onClick={() => onSearch("The Giver Lois Lowry")}><i className="chip-cover giver">G</i><span><strong>The Giver</strong><small>Lois Lowry</small></span></button>
          <button onClick={() => onSearch("The Wild Robot Peter Brown")}><i className="chip-cover wild">W</i><span><strong>Wild Robot</strong><small>Peter Brown</small></span></button>
        </div>
      </section>
      {switcherOpen && <div className="sheet-layer" onClick={() => setSwitcherOpen(false)}>
        <section className="child-switcher-sheet" onClick={(event) => event.stopPropagation()}>
          <button className="sheet-handle" onClick={() => setSwitcherOpen(false)} aria-label="Close profile switcher" />
          <span className="eyebrow">READING FOR</span>
          <h2>Choose a child</h2>
          <p>Book results will use the selected child’s content preferences.</p>
          <div className="switcher-profiles">
            {profiles.length === 0 && <div className="no-profiles"><span><Icon name="user" /></span><strong>You’re scanning as a guest</strong><p>You can scan any book now. Create a profile whenever you want personalized guidance.</p></div>}
            {profiles.map((item, index) => <button className={activeChild?.id === item.id ? "selected" : ""} key={item.id} onClick={() => switchChild(item.id)}>
              <span className={`child-avatar child-${index % 3}`}>{item.name.charAt(0).toUpperCase()}</span>
              <span><strong>{item.name}</strong><small>{ageLabel(item)} · {item.values} lens</small></span>
              {activeChild?.id === item.id ? <Icon name="check" /> : <Icon name="chevron" />}
            </button>)}
          </div>
          <button className="manage-profiles" onClick={onProfile}><Icon name={profiles.length ? "settings" : "user"} size={17} /> {profiles.length ? "Manage or add profiles" : "Create your first profile"}</button>
        </section>
      </div>}
    </main>
  );
}

/** Age or school grade; both are stored as an age in years. */
function AgePicker({ age, onChange, layout }: { age: number | null; onChange: (age: number) => void; layout: "grid" | "select" }) {
  const [mode, setMode] = useState<"age" | "grade">("age");
  const choices = mode === "age"
    ? Array.from({ length: layout === "grid" ? 15 : MAX_AGE - MIN_AGE + 1 }, (_, index) => (layout === "grid" ? 3 : MIN_AGE) + index).map((value) => ({ value, label: String(value), long: `${value} ${value === 1 ? "year" : "years"}` }))
    : GRADES.map((grade) => ({ value: grade.age, label: grade.short, long: grade.label }));
  const switchMode = (next: "age" | "grade") => {
    setMode(next);
    if (next === "grade" && age !== null && !GRADES.some((grade) => grade.age === age)) onChange(Math.min(17, Math.max(4, age)));
  };
  return (
    <div className="age-picker">
      <div className="profile-pills age-mode" role="radiogroup" aria-label="Enter age or grade">
        <button type="button" role="radio" aria-checked={mode === "age"} className={mode === "age" ? "selected" : ""} onClick={() => switchMode("age")}>Age</button>
        <button type="button" role="radio" aria-checked={mode === "grade"} className={mode === "grade" ? "selected" : ""} onClick={() => switchMode("grade")}>Grade</button>
      </div>
      {layout === "grid"
        ? <div className="age-grid single-ages">{choices.map((item) => <button type="button" className={age === item.value ? "selected" : ""} onClick={() => onChange(item.value)} key={item.label} aria-label={item.long}>{item.label}</button>)}</div>
        : <select aria-label={mode === "age" ? "Child’s age" : "Child’s grade"} value={age ?? ""} onChange={(event) => onChange(Number(event.target.value))}>
            {age === null && <option value="" disabled>{mode === "age" ? "Choose age" : "Choose grade"}</option>}
            {choices.map((item) => <option value={item.value} key={item.label}>{item.long}</option>)}
          </select>}
    </div>
  );
}

function GuestSetup({ onBack, onContinue }: { onBack: () => void; onContinue: () => void }) {
  const [age, setAge] = useState<number>(9);
  const [sensitivities, setSensitivities] = useState<FlagSettings>(() => Object.fromEntries(categories.map((item) => [item.name, "strong" as FlagLevel])));
  const continueAsGuest = () => {
    window.sessionStorage.setItem("pageclarity-guest-context", JSON.stringify({ age: String(age), sensitivities }));
    onContinue();
  };
  return (
    <main className="screen guest-setup-screen">
      <Header title="Quick Setup" onBack={onBack} />
      <div className="guest-setup-scroll">
        <div className="guest-setup-intro"><span className="eyebrow">ONE-TIME BOOK CHECK</span><h1>What should we keep in mind?</h1><p>This helps tailor this result. Nothing is saved as a child profile.</p></div>
        <section className="guest-question">
          <div className="question-number">01</div>
          <div className="question-heading"><h2>Reader’s age</h2><span>Improves age-aware guidance</span></div>
          <AgePicker age={age} onChange={setAge} layout="grid" />
        </section>
        <section className="guest-question">
          <div className="question-number">02</div>
          <div className="question-heading"><h2>Content spectrum</h2><span>Choose what you want highlighted</span></div>
          <FlagLegend />
          <div className="guest-spectrum-radios">
            {categories.map((item) => <SensitivityControl key={item.name} label={item.name} icon={item.icon} level={sensitivities[item.name]} onChange={(level) => setSensitivities((current) => ({ ...current, [item.name]: level }))} />)}
          </div>
        </section>
      </div>
      <div className="guest-setup-action"><div><Icon name="user" size={16} /><span>Guest choices apply to this analysis only</span></div><PrimaryButton onClick={continueAsGuest}>Analyze This Book</PrimaryButton></div>
    </main>
  );
}

const loadingSteps = [
  { title: "Finding the book...", detail: "Matching the ISBN or title" },
  { title: "Analyzing content...", detail: "Checking 6 content categories" },
];

// A book nobody has checked yet is read by the AI for the first time, which can take up to a minute.
// After a few seconds, say so, so the wait doesn't look like the app is stuck.
const slowSteps = [
  { after: 8, title: "This book is new to PageClarity", detail: "We’re reading up on it for the first time. Once it’s done, it opens instantly for every parent." },
  { after: 25, title: "Still reading...", detail: "Longer books take a little more time. Thanks for waiting." },
];

function Loading({ step = 1, error, onBack }: { step?: number; error?: string | null; onBack?: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    if (step < 1 || error) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [step, error]);
  const slow = step >= 1 ? [...slowSteps].reverse().find((item) => seconds >= item.after) : undefined;
  const current = slow || loadingSteps[Math.min(step, loadingSteps.length - 1)];
  if (error) {
    return (
      <main className="screen loading-screen">
        <Logo />
        <div className="loading-content loading-error" role="alert">
          <div className="loader"><div><Icon name="search" size={30} /></div></div>
          <h1>We couldn’t find that book</h1>
          <p>{error}</p>
          <PrimaryButton onClick={onBack}>Try another search</PrimaryButton>
        </div>
      </main>
    );
  }
  return (
    <main className="screen loading-screen">
      <Logo />
      <div className="loading-content" aria-live="polite">
        <div className="loader"><div><Icon name="book" size={30} /></div></div>
        <h1>{current.title}</h1>
        <p>{current.detail}</p>
        <div className="loading-steps">{[0, 1, 2, 3].map((index) => <span key={index} className={index < (step + 1) * 2 ? "done" : ""} />)}</div>
      </div>
      <p className="loading-note">{step === 0 ? "This usually takes just a few seconds." : slow ? `New books can take up to a minute · ${seconds}s` : "Books other parents have checked open in a few seconds."}</p>
    </main>
  );
}

const categoryIcons: Record<string, IconName> = Object.fromEntries(categories.map((item) => [item.name, item.icon]));
const statusTone: Record<string, string> = { None: "clear", Mild: "mild", Present: "present", Moderate: "present", Strong: "strong" };
const statusWeight: Record<string, number> = { None: 0, Mild: 4, Present: 6, Moderate: 10, Strong: 16 };
const confidenceLabel = { high: "High", medium: "Medium", low: "Low" } as const;

// Per-category flag settings. The analysis rates each category None < Mild < Present < Moderate < Strong.
//   any     = flag anything (Mild or more)
//   notable = flag Present or more
//   strong  = flag Moderate or Strong
//   off     = never flag
// Profiles store the LGBTQ+ category under the key "Homosexuality".
type FlagLevel = "any" | "notable" | "strong" | "off";
type FlagSettings = Record<string, FlagLevel>;
const flagOptions: { value: FlagLevel; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "notable", label: "Notable" },
  { value: "strong", label: "Strong" },
  { value: "off", label: "Don’t flag" },
];
// Older saved settings used numbers: 0 = any, 1 = moderate or strong, 2 = never.
const toFlagLevel = (value: unknown): FlagLevel =>
  value === 0 ? "any" : value === 1 ? "strong" : value === 2 ? "off"
  : flagOptions.some((option) => option.value === value) ? value as FlagLevel : "strong";
const toFlagSettings = (settings?: Record<string, unknown> | null): FlagSettings =>
  Object.fromEntries(Object.entries(settings || {}).map(([key, value]) => [key, toFlagLevel(value)]));
const settingKey = (category: string) => category === "LGBTQ+ Themes" ? "Homosexuality" : category;
const valuesPresets: Record<string, FlagSettings> = {
  Selective: { "Violence": "strong", "Sexual Content": "strong", "Language": "strong", "Substance Use": "strong", "Homosexuality": "strong", "Mature Themes": "strong" },
  Detailed: { "Violence": "strong", "Sexual Content": "any", "Language": "any", "Substance Use": "any", "Homosexuality": "any", "Mature Themes": "any" },
};
const statusRank: Record<string, number> = { None: 0, Mild: 1, Present: 2, Moderate: 3, Strong: 4 };
const flagMinimum: Record<FlagLevel, number> = { any: 1, notable: 2, strong: 3, off: 99 };
const crossesSetting = (status: string, level: FlagLevel = "strong") => (statusRank[status] ?? 0) >= flagMinimum[level];
// "9–10 years" -> [9, 10]; "12+" -> [12, 99]; "8" -> [8, 8]
const ageSpan = (text?: string): [number, number] | null => {
  const numbers = (text?.match(/\d+/g) || []).map(Number);
  if (!numbers.length) return null;
  return [numbers[0], numbers[1] ?? (text?.includes("+") ? 99 : numbers[0])];
};

// The profile results are viewed through: the active child profile, or "Guest".
type FamilyProfile = AgedProfile & { id: number; name: string; values: string; sensitivities: Record<string, unknown> };
const guestProfile = (): FamilyProfile => ({ id: 0, name: "Guest", age: "General", values: "Selective", sensitivities: {} });
function readActiveProfile(): FamilyProfile {
  try {
    if (window.localStorage.getItem("pageclarity-authenticated") !== "true") return guestProfile();
    const stored = JSON.parse(window.localStorage.getItem("pageclarity-profiles") || "[]");
    const activeId = Number(window.localStorage.getItem("pageclarity-active-profile"));
    const found = stored.find((item: { id: number }) => item.id === activeId) || stored[0];
    return found ? { ...found, values: normalizeValuesProfile(found.values) } : guestProfile();
  } catch {
    return guestProfile();
  }
}
/** Flag level per category for a profile; guests use their one-time setup choices. */
function readFlagSettings(profile: FamilyProfile): FlagSettings {
  if (profile.name !== "Guest") return { ...(valuesPresets[profile.values] || valuesPresets.Selective), ...toFlagSettings(profile.sensitivities) };
  try {
    const guest = JSON.parse(window.sessionStorage.getItem("pageclarity-guest-context") || "null");
    const chosen = Object.fromEntries(Object.entries(toFlagSettings(guest?.sensitivities)).map(([category, level]) => [settingKey(category), level]));
    return { ...valuesPresets.Selective, ...chosen };
  } catch {
    return { ...valuesPresets.Selective };
  }
}
/** Same fit score as the results screen: 100, minus points per category, doubled for highlights. */
function fitFor(analysis: Analysis, settings: FlagSettings) {
  const highlights = analysis.categories.filter((item) => crossesSetting(item.status, settings[settingKey(item.name)])).map((item) => item.name);
  const penalty = analysis.categories.reduce((sum, item) => sum + (statusWeight[item.status] || 0) * (highlights.includes(item.name) ? 2 : 1), 0);
  const score = Math.max(30, Math.min(99, 100 - penalty));
  const verdict = score >= 85 ? "Light guidance" : score >= 70 ? "Review together" : "Review first";
  const tone = score >= 85 ? "all-clear" : score >= 70 ? "review" : "flagged";
  return { score, verdict, tone, highlights };
}
const coverTones = ["cw", "wr", "tg"];
const coverTone = (key: string) => coverTones[[...key].reduce((sum, char) => sum + char.charCodeAt(0), 0) % coverTones.length];

function Results({ onBack, onScan, onCompare, onFlag, book, analysis, analysisError, onRetry, navigate }: { onBack: () => void; onScan: () => void; onCompare: () => void; onFlag: () => void; book?: Book | null; analysis?: Analysis | null; analysisError?: string | null; onRetry?: () => void; navigate: (screen: Screen) => void }) {
  // Real analysis when available; otherwise the built-in Charlotte's Web demo.
  const resultCategories: typeof categories = analysis
    ? analysis.categories.map((item) => ({ ...item, icon: categoryIcons[item.name] || "book", tone: statusTone[item.status] || "mild" }))
    : categories;
  const realScore = (emphasis: string[]) => {
    const penalty = resultCategories.reduce((sum, item) => sum + (statusWeight[item.status] || 0) * (emphasis.includes(item.name) ? 2 : 1), 0);
    return Math.max(30, Math.min(99, 100 - penalty));
  };
  const realVerdict = (score: number) => score >= 85 ? "Light guidance" : score >= 70 ? "Review together" : "Review first";
  const withRealScore = <T extends { score: number; verdict: string; emphasis: string[] }>(lens: T): T => {
    if (!analysis) return lens;
    const score = realScore(lens.emphasis);
    return { ...lens, score, verdict: realVerdict(score) };
  };
  const [coverFailed, setCoverFailed] = useState(false);
  // Free cross-check: library subject tags that mention content the analysis rated "None".
  const [tagMismatches, setTagMismatches] = useState<TagMismatch[]>([]);
  useEffect(() => {
    if (!book || !analysis) { setTagMismatches([]); return; }
    let cancelled = false;
    getSubjectTags(book).then((tags) => { if (!cancelled) setTagMismatches(findTagMismatches(tags, analysis)); });
    return () => { cancelled = true; };
  }, [book, analysis]);
  const showCover = Boolean(book?.coverUrl) && !coverFailed;
  const clearCount = resultCategories.filter((item) => item.status === "None").length;
  const displayTitle = book?.title || "Charlotte’s Web";
  const displayAuthor = book ? book.authors.join(", ") || "Unknown author" : "E. B. White";
  const [selectedFlag, setSelectedFlag] = useState<(typeof categories)[number] | null>(null);
  const [feedbackFlag, setFeedbackFlag] = useState<string | null>(null);
  const [feedbackType, setFeedbackType] = useState<ReportReason>("too_high");
  const [feedbackNote, setFeedbackNote] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSending, setFeedbackSending] = useState(false);

  // One report per book and category from this device; more would just be noise.
  const reportedKey = (category: string) => `pageclarity-reported:${book?.title}|${book?.authors[0] || ""}|${category}`;
  const alreadyReported = (category: string) => { try { return window.localStorage.getItem(reportedKey(category)) !== null; } catch { return false; } };
  const sendFeedback = async () => {
    setFeedbackError(null);
    // The built-in demo book has nothing to report against; just confirm.
    if (book && feedbackFlag) {
      if (alreadyReported(feedbackFlag)) { setFeedbackError("You’ve already reported this part of this book. Thank you, it’s with our team."); return; }
      setFeedbackSending(true);
      try {
        await reportAnalysis(book, feedbackFlag, feedbackType, feedbackNote, await getHumanToken());
        try { window.localStorage.setItem(reportedKey(feedbackFlag), new Date().toISOString()); } catch { /* private mode */ }
      } catch (error) {
        setFeedbackError(error instanceof Error ? error.message : "We couldn’t send your report.");
        setFeedbackSending(false);
        return;
      }
      setFeedbackSending(false);
    }
    setFeedbackNote("");
    setFeedbackSent(true);
  };
  const [feedbackSent, setFeedbackSent] = useState(false);
  // Every child profile on this phone, so the lens sheet can switch to another child.
  const [childProfiles] = useState<FamilyProfile[]>(() => {
    try {
      if (window.localStorage.getItem("pageclarity-authenticated") !== "true") return [];
      const stored = JSON.parse(window.localStorage.getItem("pageclarity-profiles") || "[]");
      return Array.isArray(stored) ? stored.map((item: FamilyProfile) => ({ ...item, values: normalizeValuesProfile(item.values) })) : [];
    } catch {
      return [];
    }
  });
  const [viewedId, setViewedId] = useState(() => Number(window.localStorage.getItem("pageclarity-active-profile")));
  const activeFamilyProfile: FamilyProfile = childProfiles.find((item) => item.id === viewedId) || childProfiles[0] || guestProfile();
  const guestContext: { age: string; sensitivities?: Record<string, unknown> } | null = (() => {
    if (activeFamilyProfile.name !== "Guest") return null;
    try { return JSON.parse(window.sessionStorage.getItem("pageclarity-guest-context") || "null"); } catch { return null; }
  })();
  // A category is highlighted only when this book's content reaches the level the settings flag.
  const highlightsFor = (settings: FlagSettings) =>
    resultCategories.filter((item) => crossesSetting(item.status, settings[settingKey(item.name)])).map((item) => item.name);
  const lensCatalog = [
    { name: "Selective", short: "Highlights only what stands out", score: 82, verdict: "Light guidance", emphasis: highlightsFor(valuesPresets.Selective) },
    { name: "Detailed", short: "Highlights any mention", score: 70, verdict: "Review first", emphasis: highlightsFor(valuesPresets.Detailed) },
  ].map(withRealScore);
  const guestSettings = Object.fromEntries(Object.entries(toFlagSettings(guestContext?.sensitivities)).map(([category, level]) => [settingKey(category), level]));
  // Saved settings win; presets fill in anything missing (older profiles, guests who skipped setup).
  const activeSettings = activeFamilyProfile.name === "Guest"
    ? { ...valuesPresets.Selective, ...guestSettings }
    : { ...(valuesPresets[activeFamilyProfile.values] || valuesPresets.Selective), ...toFlagSettings(activeFamilyProfile.sensitivities) };
  const activeHighlights = highlightsFor(activeSettings);
  const savedLens = withRealScore(activeFamilyProfile.name === "Guest"
    ? { name: "Guest", short: "One-time choices", score: Math.max(64, 90 - activeHighlights.length * 3), verdict: "Guest guidance", emphasis: activeHighlights }
    : activeFamilyProfile.values === "Custom"
    ? { name: "Custom", short: "Family-defined", score: Math.max(64, 90 - activeHighlights.length * 3), verdict: activeHighlights.length > 3 ? "Review together" : "Light guidance", emphasis: activeHighlights }
    : { ...(lensCatalog.find((item) => item.name === activeFamilyProfile.values) || lensCatalog[0]), emphasis: activeHighlights });
  const readerName = activeFamilyProfile.name === "Guest" ? "your reader" : activeFamilyProfile.name;
  // One age per reader: the guest's choice (older sessions saved a band like "9–10 years": its lower number),
  // or the profile's age, which goes up a year on each anniversary of the date it was saved.
  const readerAge = guestContext ? currentAge({ age: guestContext.age }) : activeFamilyProfile.name === "Guest" ? null : currentAge(activeFamilyProfile);
  const ageFit = (() => {
    const bookAges = ageSpan(analysis?.ageRange);
    if (!bookAges || readerAge === null) return null;
    const who = activeFamilyProfile.name === "Guest" ? "your reader" : activeFamilyProfile.name;
    if (readerAge > bookAges[1]) return { tone: "younger", text: `Written for younger readers than ${who}` };
    if (readerAge === bookAges[0] - 1) return { tone: "close", text: "A little young for this" };
    if (readerAge < bookAges[0]) return { tone: "older", text: `Written for older readers than ${who}` };
    return { tone: "fits", text: `Fits ${who}’s age` };
  })();
  // The other children's own lenses: choosing one switches the whole result (fit, age fit) to that child.
  const otherChildLenses = childProfiles.filter((child) => child.id !== activeFamilyProfile.id).map((child) => {
    const emphasis = highlightsFor(readFlagSettings(child));
    const score = analysis ? realScore(emphasis) : Math.max(64, 90 - emphasis.length * 3);
    return { name: `${child.name}’s Profile`, short: `${child.values} · ${ageLabel(child)}`, score, verdict: realVerdict(score), emphasis, savedValues: child.values, childId: child.id as number | undefined };
  });
  const profiles = [
    { ...savedLens, name: activeFamilyProfile.name === "Guest" ? "Guest mode" : `${activeFamilyProfile.name}’s Profile`, short: activeFamilyProfile.name === "Guest" ? "Balanced defaults · No profile" : `${activeFamilyProfile.values} · ${ageLabel(activeFamilyProfile)} · Active child`, savedValues: activeFamilyProfile.values, childId: undefined as number | undefined },
    ...otherChildLenses,
    ...lensCatalog.map((item) => ({ ...item, savedValues: item.name, childId: undefined as number | undefined })),
  ];
  const lensChanges = savedLens.emphasis.map((category) => ({ category, from: "Objective finding", to: "Reaches your flag setting" }));
  const [lensName, setLensName] = useState<string | null>(null);
  const profile = profiles.find((item) => item.name === lensName) || profiles[0];
  const chooseLens = (item: (typeof profiles)[number]) => {
    if (item.childId === undefined) { setLensName(item.name); return; }
    // Another child: make them the active child (same as the switcher on Home) and view this book for them.
    setViewedId(item.childId);
    setLensName(null);
    try { window.localStorage.setItem("pageclarity-active-profile", String(item.childId)); } catch { /* private mode */ }
  };
  const [profileSheet, setProfileSheet] = useState(false);
  const [comparingProfiles, setComparingProfiles] = useState(false);
  return (
    <main className="screen results-screen">
      <Header title="Book Results" onBack={onBack} action={<button className="icon-button" aria-label="Share"><Icon name="share" /></button>} />
      <TabBar navigate={navigate} />
      <div className="scroll-content">
        <section className="result-hero">
          <div className="result-backdrop"><span>{displayTitle.toUpperCase()}</span></div>
          {book ? <div className={`book-cover ${showCover ? "has-image" : ""}`}>{showCover ? <img src={book.coverUrl} alt={`Cover of ${book.title}`} onError={() => setCoverFailed(true)} /> : <><Icon name="book" size={34} /><strong>{book.title.toUpperCase()}</strong><small>{displayAuthor.toUpperCase()}</small></>}</div>
            : <div className="book-cover"><span>CHARLOTTE’S</span><Icon name="sparkle" size={34} /><strong>WEB</strong><small>E. B. WHITE</small></div>}
          <div className="book-info"><span className="eyebrow">{book ? (analysis ? "ANALYSIS COMPLETE" : "BOOK FOUND") : "SAMPLE ANALYSIS"}</span><h1>{book ? book.title : <>Charlotte’s<br />Web</>}</h1><p>{book ? [displayAuthor, book.year].filter(Boolean).join(" · ") : "E. B. White · 1952"}</p>{(analysis || !book) && <span className="age-badge">{analysis ? `Best for ages ${analysis.ageRange}` : readerAge !== null ? `Viewed for age ${readerAge}` : "Best for ages 8–12"}</span>}{ageFit && <span className={`age-fit age-fit-${ageFit.tone}`}>{ageFit.text}</span>}</div>
        </section>
        {activeFamilyProfile.name === "Guest" && childProfiles.length === 0 ? <div className="profile-lens guest-result-lens">
          <span><small>VIEWED THROUGH</small><strong>Guest choices</strong></span>
          <span className="lens-action">One-time settings</span>
        </div> : <button className="profile-lens" onClick={() => setProfileSheet(true)}>
          <span><small>VIEWED THROUGH</small><strong>{profile.name}</strong></span>
          <span className="lens-action">Change lens <Icon name="chevron" size={14} /></span>
        </button>}
        {activeFamilyProfile.name === "Guest" && <p className="profile-nudge">Create a profile to save sensitivities and see personalized age guidance.</p>}
        {book && !analysis ? <section className="analysis-error" role="alert">
          <Icon name="sparkle" size={22} />
          <div><strong>The content analysis didn’t load</strong><p>{analysisError || "The analysis service isn’t reachable right now."}</p></div>
          {onRetry && <button onClick={onRetry}>Try again</button>}
        </section> : <>
        {analysis && (analysis.confidence === "low" || !analysis.known) && <section className="confidence-warning" role="note">
          <Icon name="search" size={20} />
          <div><strong>Limited information</strong><p>We don’t know this book well, so this rating relies mostly on the publisher’s description. Skim it yourself before deciding.</p></div>
        </section>}
        {tagMismatches.length > 0 && <section className="confidence-warning" role="note">
          <Icon name="search" size={20} />
          <div><strong>Worth a second look</strong><p>Library catalogs tag this book with {tagMismatches.map((item) => `“${item.tags[0]}”`).join(", ")}, but our analysis found no {tagMismatches.map((item) => item.category).join(" or ")}. Check this part yourself.</p></div>
        </section>}
        <section className={`clarity-strip fit-strip fit-${profile.score >= 85 ? "good" : profile.score >= 70 ? "mid" : "low"}`}>
          <p className="fit-explainer">How well this book matches {readerName}’s content preferences. Every book starts at 100. Points come off for content in the book, and twice as many for categories you flag.</p>
          <div className="fit-row">
            <div className="fit-number"><small>Fit for {readerName}</small><span><b>{profile.score}</b>/100</span><span className="sr-context">Fit score {profile.score} out of 100 for {readerName}: {profile.verdict}. {profile.emphasis.length ? `Highlighted: ${profile.emphasis.join(", ")}.` : "No categories reach your flag settings."}</span></div>
            <div className="fit-verdict"><strong>{profile.verdict}</strong><div className="fit-meter" aria-hidden="true"><i style={{ width: `${profile.score}%` }} /></div></div>
          </div>
        </section>
        <section className="spectrum">
          <div className="spectrum-heading"><div><span className="eyebrow">CONTENT SPECTRUM</span><h2>What’s in the story</h2></div><span className="clear-count"><Icon name="check" size={14} /> {clearCount} all clear</span></div>
          <div className="spectrum-grid">
            {resultCategories.map((item, index) => <button className={`spectrum-tile tile-${index + 1} ${profile.emphasis.includes(item.name) ? "lens-emphasis" : ""}`} key={item.name} onClick={() => setSelectedFlag(item)}>
              <div className="tile-top"><span><Icon name={item.icon} size={18} /></span><small className={`status ${item.tone}`}>{item.status}</small></div>
              <strong>{item.name}</strong>
              <div className={`intensity ${item.tone}`}><i /><i /><i /><i /></div>
              {profile.emphasis.includes(item.name) && <span className="lens-highlight">PROFILE HIGHLIGHT</span>}
              <span className="sr-context">{item.name}: {item.status}. Presence {item.presence}. Intensity {item.intensity}. Activate for evidence and context.</span>
            </button>)}
          </div>
        </section>
        <div className="editorial-note"><span>THE SHORT VERSION</span><p>{analysis ? analysis.summary : "This classic explores friendship and loss, including the natural death of a beloved character."}</p><i>PC</i></div>
        <section className="discussion-block">
          <span className="eyebrow">READ TOGETHER</span>
          <h2>Conversation starters</h2>
          {(analysis ? analysis.conversationStarters : ["Why does Charlotte choose to help Wilbur?", "How does the story help us think about saying goodbye?"]).map((question, index) => <button key={question}><span>{String(index + 1).padStart(2, "0")}</span>{question}</button>)}
        </section>
        {analysis ? <section className="trust-block">
          <div><span className="trust-score">{confidenceLabel[analysis.confidence]}</span><span><strong>{confidenceLabel[analysis.confidence]} confidence</strong><small>{analysis.known ? "AI analysis, saved and shared with every parent who checks this book" : "Limited: this book isn’t well known to the AI"}</small></span></div>
          <dl><div><dt>Edition</dt><dd>{[book?.publisher, book?.year].filter(Boolean).join(", ") || "Not listed"}</dd></div><div><dt>ISBN</dt><dd>{book?.isbn || "Not listed"}</dd></div><div><dt>Community</dt><dd>No reviews yet</dd></div></dl>
        </section> : <section className="trust-block">
          <div><span className="trust-score">Sample</span><span><strong>Example result</strong><small>Scan or search a book to see its real analysis</small></span></div>
          <dl><div><dt>Edition</dt><dd>HarperCollins, 2012</dd></div><div><dt>Community</dt><dd>No reviews yet</dd></div></dl>
        </section>}
        </>}
        <aside className="result-disclaimer">
          <Icon name="book" size={17} />
          <p>{analysis ? "This analysis was written by AI from what it knows about the book and the publisher’s description. It can miss nuance or be wrong." : "Analysis uses public book descriptions and reviews. We haven’t independently read every book, and AI may miss nuance."} <button onClick={onFlag}>Flag it for review.</button></p>
        </aside>
        <button className="compare-link" onClick={onCompare}><span><Icon name="book" /> Compare with another book</span><Icon name="chevron" /></button>
        {analysis && <BetaButtons compact />}
      </div>
      <div className="sticky-action"><PrimaryButton icon="scan" onClick={onScan}>Scan Another Book</PrimaryButton></div>
      {selectedFlag && <div className="sheet-layer" onClick={() => setSelectedFlag(null)}>
        <section className="flag-sheet" onClick={(event) => event.stopPropagation()}>
          <button className="sheet-handle" onClick={() => setSelectedFlag(null)} aria-label="Close details" />
          <div className="sheet-title"><span><Icon name={selectedFlag.icon} /></span><div><small>CONTENT DETAIL</small><h2>{selectedFlag.name}</h2></div><span className={`status ${selectedFlag.tone}`}>{selectedFlag.status}</span></div>
          <div className="signal-pair"><div><small>PRESENCE</small><strong>{selectedFlag.presence}</strong><p>How often it appears</p></div><div><small>INTENSITY</small><strong>{selectedFlag.intensity}</strong><p>How explicit it is</p></div></div>
          <div className="context-note"><span>What we found</span><p>{selectedFlag.context}</p>{!analysis && <small>References: Chapters 8, 19 and 21 · May contain spoilers</small>}</div>
          <div className="profile-reason"><Icon name="user" size={18} /><p><strong>Why you’re seeing this</strong>{profile.emphasis.includes(selectedFlag.name) ? `Prioritized by ${profile.name} for ${activeFamilyProfile.name}.` : `Shown as part of the objective analysis for ${activeFamilyProfile.name}.`}</p></div>
          <PrimaryButton onClick={() => setSelectedFlag(null)}>Got it</PrimaryButton>
          <button className="report-analysis" onClick={() => { setFeedbackSent(false); setFeedbackFlag(selectedFlag.name); setSelectedFlag(null); }}>Something looks wrong? Report analysis</button>
        </section>
      </div>}
      {profileSheet && <div className="sheet-layer" onClick={() => setProfileSheet(false)}>
        <section className="profile-sheet" onClick={(event) => event.stopPropagation()}>
          <button className="sheet-handle" onClick={() => setProfileSheet(false)} aria-label="Close profiles" />
          <div className="profile-sheet-heading"><div><span className="eyebrow">PROFILE LENS</span><h2>{comparingProfiles ? "Compare interpretations" : "View through another lens"}</h2></div><button onClick={() => setComparingProfiles(!comparingProfiles)}>{comparingProfiles ? "Choose profile" : "Compare"}</button></div>
          {!comparingProfiles ? <>
            <p className="sheet-intro">The book’s facts stay the same. A profile only changes which findings receive emphasis.</p>
            <div className="profile-options">
              {profiles.map((item) => <button className={profile.name === item.name ? "selected" : ""} key={item.name} onClick={() => chooseLens(item)}>
                <span className="profile-initial">{item.name.charAt(0)}</span>
                <span><strong>{item.name}</strong><small>{item.short} · {item.emphasis.length} highlights</small></span>
                <b>{item.score}</b>
                {profile.name === item.name && <Icon name="check" size={17} />}
              </button>)}
            </div>
            <PrimaryButton onClick={() => setProfileSheet(false)}>Apply Profile Lens</PrimaryButton>
          </> : <>
            <div className="profile-versus"><div><small>ACTIVE CHILD</small><strong>{activeFamilyProfile.name} · {activeFamilyProfile.values}</strong><b>{savedLens.score}</b><span>{savedLens.emphasis.length} highlights</span></div><i>vs</i><div><small>OBJECTIVE BASELINE</small><strong>Neutral</strong><b>86</b><span>2 highlights</span></div></div>
            <div className="profile-differences">
              <span>WHAT CHANGES</span>
              {lensChanges.map((change) => <div key={change.category}><strong>{change.category}</strong><p>{change.from} <Icon name="arrow" size={13} /> {change.to}</p></div>)}
              <div className="unchanged"><strong>Book facts</strong><p>Unchanged across every lens</p></div>
            </div>
            <div className="facts-note"><Icon name="check" size={17} /><p><strong>One analysis, different emphasis</strong>Profiles never change what we found in the book—only how prominently each finding is shown.</p></div>
          </>}
        </section>
      </div>}
      {feedbackFlag && <div className="sheet-layer" onClick={() => setFeedbackFlag(null)}>
        <section className="feedback-sheet" onClick={(event) => event.stopPropagation()}>
          <button className="sheet-handle" onClick={() => setFeedbackFlag(null)} aria-label="Close feedback" />
          {!feedbackSent ? <>
            <span className="eyebrow">HELP IMPROVE PAGECLARITY</span>
            <h2>Report {feedbackFlag}</h2>
            <p>What looks wrong? A single report never changes a result. When several parents report the same thing, we re-check the book.</p>
            <div className="feedback-options">
              {([["too_high", "Rated too high"], ["too_low", "Rated too low"], ["wrong_details", "Description is wrong"], ["missing", "Something is missing"]] as [ReportReason, string][]).map(([value, label]) => <button className={feedbackType === value ? "selected" : ""} onClick={() => setFeedbackType(value)} key={value}><span>{feedbackType === value && <Icon name="check" size={13} />}</span>{label}</button>)}
            </div>
            <label className="feedback-note"><span>Additional detail <small>Optional</small></span><textarea placeholder="What did you notice? Please don’t include names or personal details." maxLength={500} value={feedbackNote} onChange={(event) => setFeedbackNote(event.target.value)} /></label>
            {feedbackError && <p className="feedback-error" role="alert">{feedbackError}</p>}
            <PrimaryButton onClick={sendFeedback}>{feedbackSending ? "Sending…" : "Submit for Review"}</PrimaryButton>
          </> : <div className="feedback-thanks" aria-live="polite"><div className="success-mark"><Icon name="check" size={26} /></div><h2>Thanks for the context.</h2><p>Your report has been saved for review. If other parents notice the same thing, we’ll re-check this book.</p><PrimaryButton onClick={() => { setFeedbackFlag(null); setFeedbackSent(false); }}>Done</PrimaryButton></div>}
        </section>
      </div>}
    </main>
  );
}

function History({ navigate, onOpen }: { navigate: (screen: Screen) => void; onOpen: (entry: HistoryEntry) => void }) {
  const [entries] = useState(getHistory);
  const profile = readActiveProfile();
  const settings = readFlagSettings(profile);
  return (
    <main className="screen history-screen">
      <TabBar active="history" navigate={navigate} />
      <div className="page-heading"><span className="eyebrow">YOUR LIBRARY</span><h1>Scan History</h1><p>{entries.length ? `Books you’ve checked on this device, viewed for ${profile.name === "Guest" ? "your reader" : profile.name}.` : "Books you check will appear here."}</p></div>
      {entries.length === 0 ? <div className="history-empty">
        <Icon name="book" size={30} />
        <strong>No books yet</strong>
        <p>Scan a barcode or search for a title. Each result is saved here on this device, so you can open it again any time.</p>
        <PrimaryButton icon="scan" onClick={() => navigate("bookstore")}>Scan a book</PrimaryButton>
      </div> : <div className="history-list">
        {entries.map((entry) => {
          const fit = fitFor(entry.analysis, settings);
          return <button className="history-card" key={entry.key} onClick={() => onOpen(entry)}>
            <div className={`mini-cover ${coverTone(entry.key)} ${entry.book.coverUrl ? "has-image" : ""}`}>{entry.book.coverUrl ? <img src={entry.book.coverUrl} alt="" onError={(event) => { event.currentTarget.remove(); }} /> : null}<Icon name="book" /></div>
            <div className="history-copy"><strong>{entry.book.title}</strong><span>{entry.book.authors.join(", ") || "Unknown author"}</span><small>{savedLabel(entry.savedAt)} · Fit {fit.score}/100</small></div>
            <div className="history-status"><span className={fit.tone}>{fit.verdict}</span><Icon name="chevron" size={18} /></div>
          </button>;
        })}
        <p className="history-note">Saved only on this phone. You can delete it in Profile → Privacy.</p>
        {(() => { const usage = getMonthlyUsage(); return <p className="history-note usage-note">New books checked this month: {usage.newBooks} of {usage.limit}{isOwnerPhone() ? ` (owner allowance: about $${(usage.newBooks * COST_PER_NEW_BOOK).toFixed(2)} at most, warning at ${OWNER_WARN_AT})` : ""}. Books other parents already checked don’t count.</p>; })()}
      </div>}
    </main>
  );
}

function FlagLegend() {
  return <div className="flag-legend"><p><span><b>Any</b> even mild mentions</span><span><b>Notable</b> clearly part of the story</span><span><b>Strong</b> moderate or intense content</span></p><p className="flag-neutral">Highlights only show what you asked to know about. They aren’t a judgment of the book or of anyone in it.</p></div>;
}

function SensitivityControl({ label, icon, level, onChange, disabled = false }: { label: string; icon: IconName; level: FlagLevel; onChange: (level: FlagLevel) => void; disabled?: boolean }) {
  return <div className={`toggle-row sensitivity-control ${disabled ? "preset-locked" : ""}`}><span className="toggle-label"><span><Icon name={icon} size={18} /></span>{label}</span><div className="sensitivity-radio flag-levels" role="radiogroup" aria-label={`${label}: when to flag`}>{flagOptions.map((option) => <button role="radio" aria-checked={level === option.value} disabled={disabled} className={level === option.value ? "selected" : ""} onClick={() => onChange(option.value)} key={option.value}><i />{option.label}</button>)}</div></div>;
}

function ProfileEditor({ navigate, editId }: { navigate: (screen: Screen) => void; editId: number | null }) {
  type SavedProfile = AgedProfile & { id: number; name: string; values: string; sensitivities: Record<string, unknown> };
  const sensitivityItems: { label: string; icon: IconName }[] = [
    { label: "Violence", icon: "flame" },
    { label: "Sexual Content", icon: "heart" },
    { label: "Language", icon: "language" },
    { label: "Substance Use", icon: "leaf" },
    { label: "Homosexuality", icon: "user" }, // storage key; shown as "LGBTQ+ Themes"
    { label: "Mature Themes", icon: "sparkle" },
  ];
  const defaultSensitivities: FlagSettings = { ...valuesPresets.Selective };
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem("pageclarity-profiles") || "[]");
    } catch {
      return [];
    }
  });
  // The profile being edited; null when creating a new one (or the edited one no longer exists).
  const [editing, setEditing] = useState<SavedProfile | null>(() => savedProfiles.find((item) => item.id === editId) || null);
  const isNew = !editing;
  const [name, setName] = useState(editing?.name ?? "");
  const [age, setAge] = useState<number | null>(() => currentAge(editing));
  const [profile, setProfile] = useState(editing ? normalizeValuesProfile(editing.values) : "Selective");
  const [sensitivities, setSensitivities] = useState<FlagSettings>(() => ({ ...defaultSensitivities, ...(editing ? valuesPresets[normalizeValuesProfile(editing.values)] : {}), ...toFlagSettings(editing?.sensitivities) }));
  const [savedProfile, setSavedProfile] = useState<SavedProfile | null>(null);
  const presets = valuesPresets;

  const selectValuesProfile = (nextProfile: string) => {
    setProfile(nextProfile);
    if (presets[nextProfile]) setSensitivities(presets[nextProfile]);
  };

  const saveProfile = () => {
    const base: SavedProfile = { id: editing?.id ?? Date.now(), name: name.trim() || "New child", values: profile, sensitivities };
    // Keep the original save date while the age is unchanged, so the yearly increase stays on schedule.
    const next: SavedProfile = age === null ? base
      : editing && typeof editing.ageYears === "number" && currentAge(editing) === age ? { ...base, ageYears: editing.ageYears, ageSetOn: editing.ageSetOn }
      : withAge(base, age);
    const updated = editing ? savedProfiles.map((item) => item.id === editing.id ? next : item) : [...savedProfiles, next];
    setSavedProfiles(updated);
    window.localStorage.setItem("pageclarity-profiles", JSON.stringify(updated));
    if (savedProfiles.length === 0) window.localStorage.setItem("pageclarity-active-profile", String(next.id));
    if (editing) setEditing(next);
    setSavedProfile(next);
  };

  const createAnother = () => {
    setEditing(null);
    setName("");
    setAge(null);
    setProfile("Selective");
    setSensitivities(presets.Selective);
    setSavedProfile(null);
  };

  return (
    <main className="screen settings-screen">
      <Header title={isNew ? "New Child Profile" : "Edit Child Profile"} onBack={() => navigate("settings")} />
      <div className="page-heading compact profile-editor-heading"><span className="eyebrow">PERSONALIZE</span><h1>{isNew ? "Create a profile" : `${editing.name}’s Profile`}</h1><p>Tailor recommendations for your family.</p></div>
      <div className="settings-scroll">
        {savedProfiles.length > 0 && <section className="saved-profile-strip">
          <div><span className="eyebrow">SAVED PROFILES</span><strong>{savedProfiles.length} {savedProfiles.length === 1 ? "child" : "children"}</strong></div>
          <div className="saved-avatars">{savedProfiles.slice(-3).map((item) => <span key={item.id} title={item.name}>{item.name.charAt(0).toUpperCase()}</span>)}</div>
        </section>}
        <section className="settings-card">
          <div className="settings-title"><span><Icon name="user" /></span><div><h2>Child Profile</h2><p>Basic details for better guidance</p></div></div>
          <label className="field"><span>Child’s name</span><input placeholder="Enter name" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <div className="field age-field"><span>Age</span><AgePicker age={age} onChange={setAge} layout="select" /><small className="preset-description">Goes up by a year automatically each year. Only the age is kept, on this phone.</small></div>
          <div className="field"><span>Content preferences</span><div className="profile-pills three-options">{presetNames.map((item) => <button className={profile === item ? "selected" : ""} onClick={() => selectValuesProfile(item)} key={item}>{item}</button>)}</div><small className="preset-description">{presetDescriptions[profile]}</small></div>
        </section>
        <section className="settings-card sensitivity">
          <div className="settings-title"><span><Icon name="settings" /></span><div><h2>Flag Sensitivity</h2><p>Choose the minimum level you want highlighted</p></div></div>
          <FlagLegend />
          {profile !== "Custom" && <div className="preset-notice"><Icon name="check" size={16} /><p><strong>{profile} preset applied</strong>Change any category below and it switches to Custom.</p></div>}
          {sensitivityItems.map((item) => <SensitivityControl key={item.label} label={item.label === "Homosexuality" ? "LGBTQ+ Themes" : item.label} icon={item.icon} level={sensitivities[item.label]} onChange={(level) => { setSensitivities((current) => ({ ...current, [item.label]: level })); if (level !== sensitivities[item.label]) setProfile("Custom"); }} />)}
        </section>
        <PrimaryButton onClick={saveProfile}>Save Profile</PrimaryButton>
      </div>
      {savedProfile && <div className="sheet-layer" onClick={() => setSavedProfile(null)}>
        <section className="save-success-sheet" onClick={(event) => event.stopPropagation()}>
          <div className="success-mark"><Icon name="check" size={26} /></div>
          <span className="eyebrow">PROFILE SAVED</span>
          <h2>{savedProfile.name} is all set.</h2>
          <p>PageClarity will now use this {savedProfile.values.toLowerCase()} profile when highlighting books{currentAge(savedProfile) !== null ? ` and checking them against age ${currentAge(savedProfile)}` : ""}.</p>
          <PrimaryButton onClick={createAnother}>Create Another Profile</PrimaryButton>
          <button className="done-button" onClick={() => navigate("settings")}>Done for now</button>
        </section>
      </div>}
    </main>
  );
}

function SettingsOverview({ navigate, addProfile, editProfile, onLogin, onSignup, onSignOut }: { navigate: (screen: Screen) => void; addProfile: () => void; editProfile: (id: number) => void; onLogin: () => void; onSignup: () => void; onSignOut: () => void }) {
  type ProfileSummary = AgedProfile & { id: number; name: string; values: string };
  const isAuthenticated = window.localStorage.getItem("pageclarity-authenticated") === "true";
  const [account, setAccount] = useState<{ name: string; email: string } | null>(() => {
    if (!isAuthenticated) return null;
    try {
      const saved = JSON.parse(window.localStorage.getItem("pageclarity-account") || "null");
      // Logging in used to save a sample name ("Sarah Mitchell"); replace it with one from the email.
      if (saved?.name === "Sarah Mitchell") {
        const fixed = { ...saved, name: nameFromEmail(saved.email || "") };
        window.localStorage.setItem("pageclarity-account", JSON.stringify(fixed));
        return fixed;
      }
      return saved;
    } catch { return null; }
  });
  const [editingAccount, setEditingAccount] = useState(false);
  const saveAccount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const email = String(form.get("email") || "").trim();
    if (!name || !email) return;
    const updated = { name, email };
    window.localStorage.setItem("pageclarity-account", JSON.stringify(updated));
    setAccount(updated);
    setEditingAccount(false);
  };
  const [profiles, setProfiles] = useState<ProfileSummary[]>(() => {
    try {
      if (!isAuthenticated) return [];
      const stored = window.localStorage.getItem("pageclarity-profiles");
      return stored === null ? [] : JSON.parse(stored).map((item: ProfileSummary) => ({ ...item, values: normalizeValuesProfile(item.values) }));
    } catch {
      return [];
    }
  });
  const [activeId, setActiveId] = useState<number>(() => {
    const stored = Number(window.localStorage.getItem("pageclarity-active-profile"));
    return profiles.some((item) => item.id === stored) ? stored : profiles[0]?.id || 0;
  });
  const [deleteProfile, setDeleteProfile] = useState<ProfileSummary | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const preferenceRows: { icon: IconName; title: string; detail: string }[] = [
    { icon: "user", title: "Accessibility", detail: "Text, contrast, motion and narration" },
    { icon: "check", title: "Privacy & Family Data", detail: "Manage stored information" },
    { icon: "book", title: "Sources & Methodology", detail: "How PageClarity analyzes books" },
  ];
  const selectActive = (id: number) => {
    setActiveId(id);
    window.localStorage.setItem("pageclarity-active-profile", String(id));
  };
  const confirmDelete = () => {
    if (!deleteProfile) return;
    const updated = profiles.filter((item) => item.id !== deleteProfile.id);
    setProfiles(updated);
    window.localStorage.setItem("pageclarity-profiles", JSON.stringify(updated));
    if (activeId === deleteProfile.id) {
      const nextId = updated[0]?.id || 0;
      setActiveId(nextId);
      window.localStorage.setItem("pageclarity-active-profile", String(nextId));
    }
    setDeleteProfile(null);
  };
  return (
    <main className="screen settings-overview">
      <TabBar active="settings" navigate={navigate} />
      <div className="settings-overview-scroll">
        <header className="settings-heading"><span className="eyebrow">PAGECLARITY</span><h1>Your Profile</h1></header>
        {account ? <section className="parent-card" onClick={() => setEditingAccount(true)}>
          <div className="parent-avatar">{account.name.split(" ").map((part) => part.charAt(0)).join("").slice(0, 2).toUpperCase()}<i /></div>
          <div><span>Parent account</span><strong>{account.name}</strong><small>{account.email}</small></div>
          <button onClick={(event) => { event.stopPropagation(); setEditingAccount(true); }} aria-label="Edit your name and email"><Icon name="chevron" /></button>
        </section> : <section className="guest-account-card">
          <div><span className="eyebrow">OPTIONAL ACCOUNT</span><h2>Keep your family setup safe.</h2><p>Sync profiles and scan history across devices. Scanning always works without an account.</p></div>
          <div><button onClick={onSignup}>Create account</button><button onClick={onLogin}>Log in</button></div>
        </section>}
        {isAuthenticated && <section className="profile-summary-section">
          <div className="settings-section-heading"><div><span className="eyebrow">FAMILY PROFILES</span><h2>Your children</h2></div></div>
          <div className="profile-summary-list">
            {profiles.length === 0 && <div className="empty-profile-summary"><Icon name="user" /><strong>No child profiles yet</strong><p>Add one for book guidance based on their age and your content preferences.</p></div>}
            {profiles.map((item, index) => <div className={`child-summary ${activeId === item.id ? "active-child" : ""}`} key={item.id}>
              <button className="child-main" onClick={() => selectActive(item.id)} aria-label={`Use ${item.name} as active profile`}>
                <span className={`child-avatar child-${index % 3}`}>{item.name.charAt(0).toUpperCase()}</span>
                <span className="child-copy"><strong>{item.name}{activeId === item.id && <b>ACTIVE</b>}</strong><small>{ageLabel(item)} · {item.values} lens</small><i><b>6</b> sensitivities configured</i></span>
              </button>
              <div className="child-actions"><button onClick={() => editProfile(item.id)} aria-label={`Edit ${item.name}`}><Icon name="settings" size={16} /></button><button onClick={() => setDeleteProfile(item)} aria-label={`Delete ${item.name}`}><Icon name="trash" size={16} /></button></div>
            </div>)}
          </div>
          <button className="add-child-card" onClick={addProfile}><span>+</span><div><strong>{profiles.length ? "Create another child profile" : "Create a child profile"}</strong><small>{profiles.length ? "Personalize guidance for a different reader" : "Personalize guidance for your reader"}</small></div></button>
        </section>}
        <section className="settings-menu">
          <div className="settings-section-heading"><div><span className="eyebrow">PREFERENCES & TRUST</span><h2>App settings</h2></div></div>
          {preferenceRows.map((item) => <button key={item.title} onClick={() => item.title === "Accessibility" ? navigate("accessibility") : item.title === "Privacy & Family Data" ? navigate("privacy") : item.title === "Sources & Methodology" ? navigate("sources") : undefined}><span><Icon name={item.icon} size={18} /></span><div><strong>{item.title}</strong><small>{item.detail}</small></div><Icon name="chevron" size={17} /></button>)}
        </section>
        <BetaButtons />
        <section className="contact-section">
          <div><span className="eyebrow">NEED A HAND?</span><h2>Contact us</h2><p>Questions, feedback, or a book result that needs a closer look? We’re here to help.</p></div>
          <button onClick={() => { setContactSent(false); setContactOpen(true); }}><Icon name="heart" size={17} /><span><strong>Send us a message</strong><small>Usually answered within 1–2 days</small></span><Icon name="chevron" size={16} /></button>
        </section>
        <div className="account-note"><Logo /><p>PageClarity never sells family reading data.</p>{isAuthenticated && <button onClick={onSignOut}>Sign out</button>}</div>
      </div>
      {deleteProfile && <div className="sheet-layer" onClick={() => setDeleteProfile(null)}>
        <section className="delete-sheet" onClick={(event) => event.stopPropagation()}>
          <div className="delete-mark"><Icon name="trash" /></div>
          <span className="eyebrow">DELETE PROFILE</span>
          <h2>Remove {deleteProfile.name}?</h2>
          <p>This removes their sensitivity settings from this device. Scan history will remain available.</p>
          <button className="destructive-button" onClick={confirmDelete}>Delete Child Profile</button>
          <button className="done-button" onClick={() => setDeleteProfile(null)}>Keep profile</button>
        </section>
      </div>}
      {editingAccount && account && <div className="sheet-layer" onClick={() => setEditingAccount(false)}>
        <section className="contact-sheet account-sheet" onClick={(event) => event.stopPropagation()}>
          <button className="sheet-handle" onClick={() => setEditingAccount(false)} aria-label="Close" />
          <span className="eyebrow">PARENT ACCOUNT</span>
          <h2>Your details</h2>
          <p>Saved only on this phone.</p>
          <form onSubmit={saveAccount}>
            <label className="auth-field"><span>Your name</span><input name="name" required defaultValue={account.name} placeholder="Parent or guardian name" autoComplete="name" /></label>
            <label className="auth-field"><span>Email address</span><input name="email" required type="email" defaultValue={account.email} placeholder="you@example.com" autoComplete="email" /></label>
            <PrimaryButton>Save</PrimaryButton>
          </form>
          <button className="done-button" onClick={() => setEditingAccount(false)}>Cancel</button>
        </section>
      </div>}
      {contactOpen && <div className="sheet-layer" onClick={() => setContactOpen(false)}>
        <section className="contact-sheet" onClick={(event) => event.stopPropagation()}>
          <button className="sheet-handle" onClick={() => setContactOpen(false)} aria-label="Close contact form" />
          {!contactSent ? <>
            <span className="eyebrow">CONTACT PAGECLARITY</span>
            <h2>How can we help?</h2>
            <p>Send us a question, concern, or piece of feedback.</p>
            <form onSubmit={(event) => { event.preventDefault(); setContactSent(true); }}>
              <div className="contact-fields-row">
                <label className="auth-field"><span>Name</span><input required defaultValue={account?.name || ""} placeholder="Your name" /></label>
                <label className="auth-field"><span>Email address</span><input required type="email" defaultValue={account?.email || ""} placeholder="you@example.com" /></label>
              </div>
              <label className="auth-field"><span>Subject</span><input required placeholder="What is this about?" /></label>
              <label className="auth-field"><span>Concern or question</span><textarea required placeholder="Tell us how we can help..." /></label>
              <PrimaryButton>Send Message</PrimaryButton>
            </form>
          </> : <div className="feedback-thanks" aria-live="polite"><div className="success-mark"><Icon name="check" size={26} /></div><h2>Message received.</h2><p>Thanks for reaching out. The PageClarity team will get back to you shortly.</p><PrimaryButton onClick={() => setContactOpen(false)}>Done</PrimaryButton></div>}
        </section>
      </div>}
    </main>
  );
}

type AccessibilityPrefs = { largeText: boolean; reducedMotion: boolean; highContrast: boolean; screenReader: boolean };

function AccessibilitySettings({ onBack }: { onBack: () => void }) {
  const [prefs, setPrefs] = useState<AccessibilityPrefs>(() => {
    try {
      return JSON.parse(window.localStorage.getItem("pageclarity-accessibility") || '{"largeText":false,"reducedMotion":false,"highContrast":false,"screenReader":true}');
    } catch {
      return { largeText: false, reducedMotion: false, highContrast: false, screenReader: true };
    }
  });
  const options: { key: keyof AccessibilityPrefs; title: string; detail: string; preview: string }[] = [
    { key: "largeText", title: "Larger text", detail: "Increase reading size across the app", preview: "Aa" },
    { key: "reducedMotion", title: "Reduced motion", detail: "Limit transitions and loading animation", preview: "—" },
    { key: "highContrast", title: "Enhanced contrast", detail: "Strengthen text, borders, and controls", preview: "◐" },
    { key: "screenReader", title: "Screen-reader detail", detail: "Add context to scores, flags, and icons", preview: "◖" },
  ];
  useEffect(() => {
    window.localStorage.setItem("pageclarity-accessibility", JSON.stringify(prefs));
    const root = document.documentElement;
    root.classList.toggle("large-text", prefs.largeText);
    root.classList.toggle("reduced-motion", prefs.reducedMotion);
    root.classList.toggle("high-contrast", prefs.highContrast);
    root.classList.toggle("screen-reader-detail", prefs.screenReader);
  }, [prefs]);
  return (
    <main className="screen accessibility-screen">
      <Header title="Accessibility" onBack={onBack} />
      <div className="accessibility-scroll">
        <div className="accessibility-intro"><span className="eyebrow">MAKE IT YOURS</span><h1>Comfortable for every reader.</h1><p>These preferences are saved on this device and apply immediately.</p></div>
        <section className="accessibility-preview" aria-live="polite"><span>PREVIEW</span><div><Logo /><p>A gentle story with themes worth discussing together.</p></div></section>
        <section className="accessibility-options">
          {options.map((item) => <button key={item.key} onClick={() => setPrefs((current) => ({ ...current, [item.key]: !current[item.key] }))} aria-pressed={prefs[item.key]}>
            <span className="accessibility-glyph">{item.preview}</span>
            <span><strong>{item.title}</strong><small>{item.detail}</small></span>
            <span className={`access-switch ${prefs[item.key] ? "on" : ""}`}><i /></span>
          </button>)}
        </section>
        <div className="accessibility-help"><Icon name="heart" /><p><strong>Need another accommodation?</strong>Contact support and tell us what would make PageClarity easier to use.</p></div>
      </div>
    </main>
  );
}

function PrivacySettings({ onBack, onManageProfiles, onAccountDeleted, onContact, onPolicy }: { onBack: () => void; onManageProfiles: () => void; onAccountDeleted: () => void; onContact: () => void; onPolicy: () => void }) {
  const [historyDeleted, setHistoryDeleted] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const exportData = () => {
    const data = {
      account: JSON.parse(window.localStorage.getItem("pageclarity-account") || "null"),
      profiles: JSON.parse(window.localStorage.getItem("pageclarity-profiles") || "[]"),
      activeProfile: window.localStorage.getItem("pageclarity-active-profile"),
      phoneId: window.localStorage.getItem("pageclarity-device"),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "pageclarity-data.json";
    link.click();
    URL.revokeObjectURL(url);
  };
  const deleteAccount = () => {
    // The phone ID goes too: future checks get a new random ID that isn't linked to past ones.
    ["pageclarity-account", "pageclarity-authenticated", "pageclarity-profiles", "pageclarity-active-profile", "pageclarity-device"].forEach((key) => window.localStorage.removeItem(key));
    window.sessionStorage.removeItem("pageclarity-guest-context");
    onAccountDeleted();
  };
  return (
    <main className="screen privacy-screen">
      <Header title="Privacy & Family Data" onBack={onBack} />
      <div className="privacy-scroll">
        <div className="privacy-intro"><span className="eyebrow">PRIVACY, MADE CLEAR</span><h1>Your data, your control.</h1><p>PageClarity stores only what’s needed to protect your family’s reading experience. Here’s exactly what we have and how to manage it.</p></div>
        <section className="privacy-explainer">
          <div><span><Icon name="user" /></span><div><h2>What’s stored on your device</h2><p>Your account details, child profiles, content settings, and scan history are saved only on this device. They aren’t sent to our servers.</p></div></div>
          <div><span><Icon name="scan" /></span><div><h2>What’s sent to our servers</h2><p>When you check a book, we send the book’s details (title, author, ISBN) to look it up and describe its content, with a random ID for this phone so we can count how many books are checked from each phone. Nothing about you or your child is sent, and the ID isn’t linked to your name or email. Deleting your account here gives the phone a new ID.</p></div></div>
        </section>
        <section className="never-sell"><Icon name="check" /><div><h2>We never sell your data.</h2><p>PageClarity does not share, sell, or monetize any information about you or your family.</p></div></section>
        <section className="data-actions">
          <div className="settings-section-heading"><div><span className="eyebrow">YOUR CONTROLS</span><h2>Manage your data</h2></div></div>
          <button onClick={() => { clearHistory(); setHistoryDeleted(true); }}><span><Icon name="clock" /></span><div><strong>{historyDeleted ? "Scan history deleted" : "Delete scan history"}</strong><small>{historyDeleted ? "History has been removed from this device" : "Remove all previously scanned books"}</small></div>{historyDeleted ? <Icon name="check" /> : <Icon name="chevron" />}</button>
          <button onClick={onManageProfiles}><span><Icon name="user" /></span><div><strong>Delete a child profile</strong><small>Choose a profile from Your Profile</small></div><Icon name="chevron" /></button>
          <button onClick={exportData}><span><Icon name="share" /></span><div><strong>Export my data</strong><small>Download a copy as a JSON file</small></div><Icon name="chevron" /></button>
          <button className="delete-account-row" onClick={() => setDeleteAccountOpen(true)}><span><Icon name="trash" /></span><div><strong>Delete my account</strong><small>Permanently remove account and family data</small></div><Icon name="chevron" /></button>
        </section>
        <div className="privacy-links">
          <p>Questions? <button onClick={onContact}>Contact Us</button></p>
          <button onClick={onPolicy}>Read our full Privacy Policy <Icon name="chevron" size={15} /></button>
        </div>
      </div>
      {deleteAccountOpen && <div className="sheet-layer" onClick={() => setDeleteAccountOpen(false)}>
        <section className="delete-sheet" onClick={(event) => event.stopPropagation()}>
          <div className="delete-mark"><Icon name="trash" /></div><span className="eyebrow">PERMANENT ACTION</span><h2>Delete your account?</h2><p>This permanently removes your account, child profiles, and saved preferences from this device.</p>
          <button className="destructive-button" onClick={deleteAccount}>Delete My Account</button><button className="done-button" onClick={() => setDeleteAccountOpen(false)}>Keep my account</button>
        </section>
      </div>}
    </main>
  );
}

function PrivacyPolicy({ onBack }: { onBack: () => void }) {
  return (
    <main className="screen policy-screen">
      <Header title="Privacy Policy" onBack={onBack} />
      <div className="policy-meta"><div><span className="eyebrow">PAGECLARITY</span><strong>Full Privacy Policy</strong><small>Effective December 9, 2026</small></div><button onClick={() => window.open(`${import.meta.env.BASE_URL}privacy-policy.html`, "_blank")}><Icon name="share" size={16} /> Open</button></div>
      <iframe className="policy-document" src={`${import.meta.env.BASE_URL}privacy-policy.html`} title="PageClarity Privacy Policy" />
    </main>
  );
}

function SourcesMethodology({ onBack, onFlag }: { onBack: () => void; onFlag: () => void }) {
  return (
    <main className="screen sources-screen">
      <Header title="Sources & Methodology" onBack={onBack} />
      <div className="sources-scroll">
        <div className="sources-intro"><span className="eyebrow">BEHIND EACH RESULT</span><h1>How PageClarity analyzes books.</h1><p>We combine publicly available book data with AI analysis to flag content based on your family’s settings. Here’s exactly how it works.</p></div>
        <section className="method-step"><span>01</span><div><h2>Where our book data comes from</h2><p>We pull titles, authors, descriptions, and library subject tags from Google Books and Open Library, two of the largest public book databases. When a book has a Wikipedia article, we also use its plot and themes sections.</p></div></section>
        <section className="method-step"><span>02</span><div><h2>How content is analyzed</h2><p>Our AI describes what each book contains in six categories: language, violence, sexual content, LGBTQ+ themes, substance use, and mature themes. It reports facts in neutral terms and doesn’t judge whether content is good or bad. Your family’s settings then decide which findings are highlighted for your child.</p></div></section>
        <section className="category-definitions">
          <span className="eyebrow">CONTENT GUIDE</span><h2>What each category means</h2>
          <p className="guide-intro">Each category is rated by its most intense moment, using this scale. The same scale is given to the AI for every book.</p>
          <dl>{RATING_GUIDE.map(({ category, covers, levels }) => (
            <div key={category}>
              <dt>{category}</dt><dd>{covers}</dd>
              <ul className="guide-levels">{(Object.keys(levels) as GuideLevel[]).map((level) => <li key={level}><b>{level}</b><span>{levels[level]}</span></li>)}</ul>
            </div>
          ))}</dl>
        </section>
        <section className="limitations"><span><Icon name="sparkle" /></span><div><h2>Our honest limitations</h2><p>Our analysis is based on publicly available descriptions and reviews — we have not independently read every book in our database. Newer or lesser-known titles may have limited data. AI can miss nuance, so for books that matter most to your family, we always recommend reading a few reviews yourself.</p></div></section>
        <div className="flag-review"><p>Think we got a book wrong?</p><button onClick={onFlag}>Flag it for review <Icon name="chevron" size={15} /></button><span>Our team will take a closer look.</span></div>
      </div>
    </main>
  );
}

function ContactPage({ onBack, context }: { onBack: () => void; context: "review" | "general" }) {
  const [sent, setSent] = useState(false);
  const account: { name: string; email: string } | null = (() => {
    try { return JSON.parse(window.localStorage.getItem("pageclarity-account") || "null"); } catch { return null; }
  })();
  return (
    <main className="screen contact-page">
      <Header title="Contact Us" onBack={onBack} />
      <div className="contact-page-scroll">
        {!sent ? <>
          <div className="contact-page-intro"><span className="eyebrow">{context === "review" ? "FLAG FOR REVIEW" : "CONTACT PAGECLARITY"}</span><h1>{context === "review" ? "Tell us what looks wrong." : "How can we help?"}</h1><p>{context === "review" ? "Share the book and your concern. Our team will take a closer look at the analysis." : "Send us a privacy question, concern, or piece of feedback."}</p></div>
          <form onSubmit={(event) => { event.preventDefault(); setSent(true); }}>
            <label className="auth-field"><span>Name</span><input required defaultValue={account?.name || ""} placeholder="Your name" /></label>
            <label className="auth-field"><span>Email address</span><input required type="email" defaultValue={account?.email || ""} placeholder="you@example.com" /></label>
            <label className="auth-field"><span>Subject</span><input required defaultValue={context === "review" ? "Book analysis review" : ""} placeholder="What is this about?" /></label>
            <label className="auth-field"><span>Concern or question</span><textarea required placeholder={context === "review" ? "Book title and what we should review..." : "Tell us how we can help..."} /></label>
            <PrimaryButton>{context === "review" ? "Submit for Review" : "Send Message"}</PrimaryButton>
          </form>
        </> : <div className="contact-page-success" aria-live="polite"><div className="success-mark"><Icon name="check" size={26} /></div><span className="eyebrow">MESSAGE RECEIVED</span><h1>Thanks for helping us improve.</h1><p>Our team will review the book information and your concern.</p><PrimaryButton onClick={onBack}>{context === "review" ? "Back to Methodology" : "Back to Privacy"}</PrimaryButton></div>}
      </div>
    </main>
  );
}

/** "aisha.khokhar@gmail.com" -> "Aisha Khokhar". A starting point the parent can edit. */
function nameFromEmail(email: string) {
  const local = email.split("@")[0] || "";
  const words = local.replace(/[0-9]+/g, " ").split(/[._\-+\s]+/).filter(Boolean);
  return words.length ? words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : "Parent";
}

function AuthScreen({ mode, onBack, onSwitch, onComplete }: { mode: "login" | "signup"; onBack: () => void; onSwitch: () => void; onComplete: (account: { name: string; email: string }) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const isSignup = mode === "signup";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!email || !password || (isSignup && !name)) return;
    // Accounts live on this phone only, so logging in can't look up a name: keep the one saved
    // for this email, or start from the email (the parent can change it in Profile).
    const saved = (() => { try { return JSON.parse(window.localStorage.getItem("pageclarity-account") || "null"); } catch { return null; } })();
    const loginName = saved?.email?.toLowerCase() === email.toLowerCase() && saved?.name && saved.name !== "Sarah Mitchell" ? saved.name : nameFromEmail(email);
    const account = { name: isSignup ? name.trim() : loginName, email };
    if (isSignup) {
      window.localStorage.setItem("pageclarity-profiles", "[]");
      window.localStorage.setItem("pageclarity-active-profile", "0");
    } else {
      // Signing out switches to guest mode; logging back in picks the first child again.
      try {
        const profiles = JSON.parse(window.localStorage.getItem("pageclarity-profiles") || "[]");
        const active = Number(window.localStorage.getItem("pageclarity-active-profile") || "0");
        if (Array.isArray(profiles) && profiles.length && !profiles.some((item: { id: number }) => item.id === active)) {
          window.localStorage.setItem("pageclarity-active-profile", String(profiles[0].id));
        }
      } catch { /* keep guest mode */ }
    }
    window.localStorage.setItem("pageclarity-account", JSON.stringify(account));
    window.localStorage.setItem("pageclarity-authenticated", "true");
    onComplete(account);
  };
  return (
    <main className="screen auth-screen">
      <div className="auth-top"><button className="icon-button" onClick={onBack} aria-label="Go back"><Icon name="arrow" /></button><Logo /></div>
      <div className="auth-body">
        <span className="eyebrow">{isSignup ? "YOUR READING COMPANION" : "WELCOME BACK"}</span>
        <h1>{isSignup ? "Save what matters to your family." : "Continue your family’s reading journey."}</h1>
        <p>{isSignup ? "Sync profiles, preferences, and scan history across every device." : "Log in to restore your profiles and personalized guidance."}</p>
        <form onSubmit={submit}>
          {isSignup && <label className="auth-field"><span>Your name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Parent or guardian name" autoComplete="name" /></label>}
          <label className="auth-field"><span>Email address</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" /></label>
          <label className="auth-field"><span>Password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" autoComplete={isSignup ? "new-password" : "current-password"} /></label>
          {!isSignup && <button type="button" className="forgot-link">Forgot password?</button>}
          <PrimaryButton>{isSignup ? "Create Free Account" : "Log In"}</PrimaryButton>
        </form>
        <div className="auth-trust"><span><Icon name="check" size={14} /> No account required to scan</span><span><Icon name="check" size={14} /> Family data stays private</span></div>
      </div>
      <div className="auth-switch"><span>{isSignup ? "Already have an account?" : "New to PageClarity?"}</span><button onClick={onSwitch}>{isSignup ? "Log in" : "Create an account"}</button></div>
    </main>
  );
}

const barcodeHints = new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]], [DecodeHintType.TRY_HARDER, true]]);

// The browser's own barcode reader (Chrome on Android, some others). Faster and better with
// glare and angles than the JavaScript reader, which is the fallback everywhere else.
type NativeBarcodeDetector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
async function nativeIsbnDetector(): Promise<NativeBarcodeDetector | null> {
  const Detector = (window as unknown as { BarcodeDetector?: { new (options: { formats: string[] }): NativeBarcodeDetector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
  if (!Detector) return null;
  try {
    const formats = await Detector.getSupportedFormats?.();
    if (formats && !formats.includes("ean_13")) return null;
    return new Detector({ formats: ["ean_13"] });
  } catch {
    return null;
  }
}

function BookstoreMode({ onBack, onResults, onCompare, onFound }: { onBack: () => void; onResults: () => void; onCompare: () => void; onFound: (query: string) => void }) {
  const [tray] = useState(getCompareEntries);
  const [flash, setFlash] = useState(false);
  const [scanMode, setScanMode] = useState<"isbn" | "cover">("isbn");
  const [camera, setCamera] = useState<"starting" | "live" | "unavailable">("starting");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [manualIsbn, setManualIsbn] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [torch, setTorch] = useState<"unsupported" | "off" | "on">("unsupported");
  const [struggling, setStruggling] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const scanModeRef = useRef(scanMode);
  const foundRef = useRef(false);
  scanModeRef.current = scanMode;

  const finish = (query: string) => {
    if (foundRef.current) return;
    foundRef.current = true;
    navigator.vibrate?.(60);
    onFound(query);
  };

  // Cover reading needs a human-check token; start one now so the shutter doesn't wait.
  useEffect(() => { prepareHumanToken(); }, []);

  useEffect(() => {
    let controls: IScannerControls | undefined;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let cancelled = false;
    const onCode = (text: string) => {
      if (scanModeRef.current !== "isbn" || !isIsbn(text)) return;
      setFlash(true);
      finish(cleanIsbn(text));
    };
    (async () => {
      const video = videoRef.current;
      if (!navigator.mediaDevices?.getUserMedia || !video) { setCamera("unavailable"); return; }
      try {
        // A sharper picture than the default 640x480 makes small barcodes readable.
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        const capabilities = (track.getCapabilities?.() || {}) as { torch?: boolean; focusMode?: string[] };
        if (capabilities.focusMode?.includes("continuous")) {
          track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
        }
        if (capabilities.torch) setTorch("off");

        const native = await nativeIsbnDetector();
        if (cancelled) return;
        if (native) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
          const scan = async () => {
            if (cancelled) return;
            if (video.readyState >= 2) {
              try {
                const codes = await native.detect(video);
                codes.forEach((code) => onCode(code.rawValue));
              } catch {
                // a frame that couldn't be read; try the next one
              }
            }
            timer = window.setTimeout(scan, 120);
          };
          void scan();
        } else {
          const reader = new BrowserMultiFormatReader(barcodeHints, { delayBetweenScanAttempts: 100 });
          controls = await reader.decodeFromStream(stream, video, (result) => { if (result) onCode(result.getText()); });
          if (cancelled) { controls.stop(); return; }
        }
        setCamera("live");
      } catch {
        if (!cancelled) setCamera("unavailable");
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controls?.stop();
      stream?.getTracks().forEach((track) => track.stop());
      trackRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After a few seconds without a read, offer tips and the typed ISBN.
  useEffect(() => {
    setStruggling(false);
    if (camera !== "live" || scanMode !== "isbn") return;
    const timeout = window.setTimeout(() => setStruggling(true), 8000);
    return () => window.clearTimeout(timeout);
  }, [camera, scanMode]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || torch === "unsupported") return;
    const next = torch === "on" ? "off" : "on";
    try {
      await track.applyConstraints({ advanced: [{ torch: next === "on" } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorch("unsupported");
    }
  };

  const captureCover = async () => {
    const video = videoRef.current;
    if (!video || camera !== "live" || busy) return;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 350);
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight)); // smaller upload, still sharp enough to read a title
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
    setBusy(true);
    setMessage("Reading the cover...");
    try {
      const cover = await identifyCover(image, await getHumanToken());
      if (cover.found && cover.title) finish(`${cover.title} ${cover.author}`.trim());
      else setMessage("We couldn’t read a title. Fill the frame with the cover and try again.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn’t read that cover.");
    } finally {
      setBusy(false);
    }
  };

  const capture = () => {
    if (scanMode === "cover") { void captureCover(); return; }
    setMessage(camera === "live" ? "Barcodes scan automatically. Hold the ISBN barcode inside the frame." : null);
  };

  const submitManual = (event: FormEvent) => {
    event.preventDefault();
    if (isIsbn(manualIsbn)) finish(cleanIsbn(manualIsbn));
    else setMessage("Enter the 10 or 13 digit ISBN printed above the barcode.");
  };

  return (
    <main className={`screen bookstore-screen ${flash ? "captured" : ""}`}>
      <header className="camera-header"><button className="icon-button" onClick={onBack} aria-label="Go back"><Icon name="arrow" /></button><div><strong>Rapid Scan</strong><span>ISBN or book cover</span></div><span className="offline-dot">{camera === "live" ? "LIVE" : camera === "starting" ? "STARTING" : "NO CAMERA"}</span></header>
      <div className="camera-mode-switch" role="radiogroup" aria-label="Scan type"><button className={scanMode === "isbn" ? "selected" : ""} role="radio" aria-checked={scanMode === "isbn"} onClick={() => { setScanMode("isbn"); setMessage(null); }}><Icon name="scan" size={15} /> ISBN barcode</button><button className={scanMode === "cover" ? "selected" : ""} role="radio" aria-checked={scanMode === "cover"} onClick={() => { setScanMode("cover"); setMessage(null); }}><Icon name="book" size={15} /> Book cover</button></div>
      <div className={`camera-view camera-${camera} ${manualOpen ? "camera-typing" : ""}`}>
        <video ref={videoRef} className="camera-feed" muted playsInline autoPlay aria-hidden="true" />
        <div className="camera-grain" />
        {camera === "starting" && (scanMode === "isbn" ? <div className="barcode-art"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div> : <div className="cover-scan-art"><span>THE</span><strong>WILD<br />ROBOT</strong><i /><small>PETER BROWN</small></div>)}
        {camera === "live" && torch !== "unsupported" && <button className={`torch-button ${torch === "on" ? "on" : ""}`} onClick={toggleTorch} aria-pressed={torch === "on"} aria-label={torch === "on" ? "Turn off light" : "Turn on light"}><Icon name="sparkle" size={18} /> {torch === "on" ? "Light on" : "Light"}</button>}
        {camera !== "unavailable" && !manualOpen && <div className={`scan-reticle ${scanMode}`}><span /><span /><span /><span /><div><Icon name={scanMode === "isbn" ? "scan" : "book"} size={18} /> Align {scanMode === "isbn" ? "an ISBN barcode" : "the entire book cover"}</div></div>}
        {camera === "unavailable" || manualOpen ? <form className="camera-fallback" onSubmit={submitManual}>
          <p>{camera === "unavailable" ? "Camera isn’t available. Allow camera access in your browser settings, or type the ISBN." : "Type the ISBN printed above the barcode (it starts with 978 or 979)."}</p>
          <div><input id="manual-isbn" inputMode="numeric" placeholder="ISBN, e.g. 9780064400558" aria-label="ISBN" value={manualIsbn} onChange={(event) => setManualIsbn(event.target.value)} /><button type="submit">Look up</button></div>
        </form> : <p>{message || (scanMode === "isbn" ? (struggling ? `Having trouble? Move a little closer, tilt the book to avoid glare${torch !== "unsupported" ? ", or turn on the light" : ", or find brighter light"}. Mass-market paperbacks: scan the barcode inside the front cover.` : "Hold steady · Barcodes scan automatically") : "Keep the title and author inside the frame, then tap the shutter")}</p>}
        {(camera === "unavailable" || manualOpen) && message && <p className="camera-message" role="status">{message}</p>}
        {camera !== "unavailable" && scanMode === "isbn" && <button className="type-isbn" onClick={() => { setManualOpen(!manualOpen); setMessage(null); }}>{manualOpen ? "Use the camera" : "Type the ISBN instead"}</button>}
      </div>
      <div className="camera-controls">
        <div className="scan-tray">
          <div className="tray-covers">{tray.length ? tray.map((entry) => <i key={entry.key}>{entry.book.title.replace(/^(the|a|an)\s+/i, "")[0]?.toUpperCase()}</i>) : <i className="tray-empty">+</i>}</div>
          <button onClick={onCompare}><span><strong>{tray.length === 1 ? "1 book" : `${tray.length} books`}</strong><small>{tray.length ? "Comparison tray" : "Scanned books gather here"}</small></span><Icon name="chevron" /></button>
        </div>
        <div className="shutter-row"><button className="mini-camera-action" aria-label="Toggle light" disabled><Icon name="sparkle" /></button><button className="shutter" onClick={capture} disabled={busy} aria-label={scanMode === "isbn" ? "Capture barcode" : "Capture book cover"}><span /></button><button className="mini-camera-action" onClick={onResults} aria-label="Open last result"><Icon name="book" /></button></div>
      </div>
    </main>
  );
}

// "Which book?" A typed title can match several books (a series, or books with the same
// name), so the parent picks the right one before anything is analyzed.
function BookChooser({ query, onPick, onBack, onLookupAnyway }: { query: string; onPick: (book: Book) => void; onBack: () => void; onLookupAnyway: () => void }) {
  const [results, setResults] = useState<Book[] | null>(null);
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    setResults(null);
    searchBooks(query).then((books) => {
      if (cancelled) return;
      if (books.length === 1) onPick(books[0]);
      else setResults(books);
    }).catch(() => { if (!cancelled) onLookupAnyway(); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  return (
    <main className="screen choose-screen">
      <Header title="Which book?" onBack={onBack} />
      <div className="choose-scroll">
        <div className="choose-intro"><span className="eyebrow">RESULTS FOR “{query.toUpperCase()}”</span><h1>{results === null ? "Finding books…" : results.length ? "Pick the book you mean." : "No books matched."}</h1>
          <p>{results === null ? "Checking the library catalog." : results.length ? "Series are listed in reading order." : "Check the spelling, add the author’s name, or scan the ISBN barcode."}</p></div>
        {results === null && <div className="choose-loading" aria-hidden="true">{[0, 1, 2, 3].map((index) => <div key={index}><i /><span><b /><b /></span></div>)}</div>}
        {results && results.length > 0 && <div className="choose-list">
          {results.map((book, index) => {
            const key = `${book.title}|${book.authors[0]}|${index}`;
            const showCover = book.coverUrl && !failedCovers.includes(key);
            return <button key={key} className="choose-card" onClick={() => onPick(book)}>
              <span className={`choose-cover ${showCover ? "has-image" : coverTone(book.title)}`}>{showCover ? <img src={book.coverUrl} alt="" loading="lazy" onError={() => setFailedCovers((current) => [...current, key])} /> : <Icon name="book" />}</span>
              <span className="choose-copy"><strong>{book.title}</strong><small>{[book.authors.join(", "), book.year].filter(Boolean).join(" · ")}</small></span>
              <Icon name="chevron" size={18} />
            </button>;
          })}
        </div>}
        {results !== null && <button className="choose-anyway" onClick={onLookupAnyway}>{results.length ? "Not listed? Look up my search as typed" : "Look up my search anyway"}</button>}
      </div>
    </main>
  );
}

const statusOrder = ["None", "Mild", "Present", "Moderate", "Strong"];

function Compare({ onBack, onScan, onOpen }: { onBack: () => void; onScan: () => void; onOpen: (entry: HistoryEntry) => void }) {
  const [entries, setEntries] = useState(getCompareEntries);
  const [picking, setPicking] = useState(false);
  const profile = readActiveProfile();
  const settings = readFlagSettings(profile);
  const reader = profile.name === "Guest" ? "your reader" : profile.name;
  const fits = entries.map((entry) => fitFor(entry.analysis, settings));
  const others = getHistory().filter((entry) => !entries.some((item) => item.key === entry.key));
  const refresh = () => setEntries(getCompareEntries());
  const remove = (key: string) => { removeFromCompare(key); refresh(); };
  const add = (key: string) => { addToCompare(key); setPicking(false); refresh(); };
  const columns = { gridTemplateColumns: `repeat(${Math.max(entries.length, 1)}, 1fr)` };

  // Mark the best value in a row only when the books actually differ.
  const bestIndexes = (values: number[], higherIsBetter: boolean) => {
    if (values.length < 2 || values.every((value) => value === values[0])) return [];
    const best = higherIsBetter ? Math.max(...values) : Math.min(...values);
    return values.map((value, index) => value === best ? index : -1).filter((index) => index >= 0);
  };
  const scoreRow = { label: `Fit for ${reader}`, values: fits.map((fit) => `${fit.score}`), best: bestIndexes(fits.map((fit) => fit.score), true), flagged: [] as boolean[] };
  const ageRow = { label: "Best for", values: entries.map((entry) => entry.analysis.ageRange), best: [] as number[], flagged: [] as boolean[] };
  const categoryRows = categories.map((category) => {
    const statuses = entries.map((entry) => entry.analysis.categories.find((item) => item.name === category.name)?.status || "None");
    return { label: category.name, values: statuses, best: bestIndexes(statuses.map((status) => statusOrder.indexOf(status)), false), flagged: statuses.map((status) => crossesSetting(status, settings[settingKey(category.name)])) };
  });
  const topScore = Math.max(...fits.map((fit) => fit.score));
  const leaders = entries.filter((_, index) => fits[index].score === topScore);

  return (
    <main className="screen compare-screen">
      <Header title="Compare Books" onBack={onBack} />
      <div className="compare-scroll">
        <div className="compare-intro"><span className="eyebrow">SIDE BY SIDE</span><h1>Which story fits?</h1><p>{entries.length >= 2 ? `Compared using ${profile.name === "Guest" ? "your one-time" : `${profile.name}’s`} content preferences.` : `Add ${entries.length ? "one more book" : "two or three books"} to compare them for ${reader}.`}</p></div>
        {entries.length > 0 && <div className="compare-books" style={columns}>
          {entries.map((entry) => <div key={entry.key}>
            <button className="compare-remove" onClick={() => remove(entry.key)} aria-label={`Remove ${entry.book.title}`}>×</button>
            <button className="compare-open" onClick={() => onOpen(entry)}>
              <span className={`compare-cover ${entry.book.coverUrl ? "has-image" : `c-${["one", "two", "three"][coverTones.indexOf(coverTone(entry.key))]}`}`}>{entry.book.coverUrl ? <img src={entry.book.coverUrl} alt="" /> : entry.book.title.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}</span>
              <strong>{entry.book.title}</strong><small>{entry.book.authors[0] || "Unknown author"}</small>
            </button>
          </div>)}
        </div>}
        {entries.length >= 2 && <>
          <div className="comparison-table">
            {[scoreRow, ageRow, ...categoryRows].map((row) => <div className="comparison-row" key={row.label}><span>{row.label}</span><div style={columns}>{row.values.map((value, index) => <strong className={[row.best.includes(index) ? "best" : "", row.flagged[index] ? "flagged" : ""].join(" ").trim()} key={index}>{value}</strong>)}</div></div>)}
          </div>
          <p className="compare-legend"><span className="legend-best">Green</span> = least of this in the group · <span className="legend-flag">underlined</span> = reaches {reader}’s flag setting</p>
          <div className="comparison-pick"><Icon name="sparkle" /><p>{leaders.length === 1
            ? <><strong>Closest match: {leaders[0].book.title}</strong>It has the highest fit score ({topScore}/100) for {reader}’s content preferences.</>
            : <><strong>It’s a tie</strong>{leaders.map((entry) => entry.book.title).join(" and ")} have the same fit score ({topScore}/100). Open each one to read the details.</>}</p></div>
        </>}
        {entries.length < MAX_COMPARE && (picking ? <div className="compare-picker">
          <span className="eyebrow">FROM YOUR HISTORY</span>
          {others.length ? others.slice(0, 10).map((entry) => <button key={entry.key} onClick={() => add(entry.key)}><strong>{entry.book.title}</strong><small>{entry.book.authors[0] || "Unknown author"}</small><span>Add</span></button>)
            : <p>No other books in your history yet.</p>}
          <button className="compare-picker-scan" onClick={onScan}><Icon name="scan" size={16} /> Scan or search a new book</button>
        </div> : <button className="add-compare" onClick={() => (others.length ? setPicking(true) : onScan())}><span>+</span>Add {entries.length ? "another" : "a"} book</button>)}
        {entries.length >= MAX_COMPARE && <p className="compare-full">Three books is the most you can compare. Remove one to add another.</p>}
      </div>
    </main>
  );
}

type AnalysisOutcome =
  | { kind: "lookupFailed"; message: string }
  | { kind: "done"; book: Book; analysis: Analysis | null; error: string | null };

// Screens that are steps on the way somewhere: the next screen replaces them, so Back skips over them.
const passThroughScreens: Screen[] = ["choose", "guestSetup", "loading", "login", "signup"];
// Tab screens: going to one that is already open further back returns to it instead of stacking another copy.
const tabScreens: Screen[] = ["home", "history", "settings"];

export default function App() {
  const [screen, setScreenState] = useState<Screen>("home");
  // Screen history mirrored in the browser's history, so the phone's Back button and swipe-back
  // move between screens (before, they left the app) and every in-app back arrow goes to the screen you came from.
  const stackRef = useRef<Screen[]>(["home"]);
  useEffect(() => {
    window.history.replaceState({ pcScreen: "home", pcIndex: 0 }, "");
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { pcScreen?: Screen; pcIndex?: number } | null;
      if (!state?.pcScreen || typeof state.pcIndex !== "number") { stackRef.current = ["home"]; setScreenState("home"); return; }
      const stack = stackRef.current.slice(0, state.pcIndex + 1);
      stack[state.pcIndex] = state.pcScreen;
      stackRef.current = stack;
      setScreenState(state.pcScreen);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const setScreen = (next: Screen, options?: { replace?: boolean }) => {
    const stack = stackRef.current;
    const top = stack.length - 1;
    if (stack[top] === next) return;
    const earlier = tabScreens.includes(next) ? stack.lastIndexOf(next) : top >= 1 && stack[top - 1] === next ? top - 1 : -1;
    if (earlier >= 0) { window.history.go(earlier - top); return; }
    if (options?.replace || passThroughScreens.includes(stack[top])) {
      stack[top] = next;
      window.history.replaceState({ pcScreen: next, pcIndex: top }, "");
    } else {
      stack.push(next);
      window.history.pushState({ pcScreen: next, pcIndex: top + 1 }, "");
    }
    setScreenState(next);
  };
  /** Back to the previous screen; `fallback` when this is the first screen opened. */
  const goBack = (fallback: Screen = "home") => {
    if (stackRef.current.length > 1) window.history.back(); else setScreen(fallback, { replace: true });
  };
  // The owner's private link (?owner=...) unlocks the bigger testing allowance on this phone.
  useEffect(() => {
    unlockOwnerFromUrl().then((unlocked) => {
      if (unlocked) window.alert("Owner allowance is on for this phone: up to 100 new books a month, with a warning at about $5.");
    });
  }, []);
  const [editingProfileId, setEditingProfileId] = useState<number | null>(null);
  const [contactContext, setContactContext] = useState<"review" | "general">("general");
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loadingStep, setLoadingStep] = useState(0);
  const [returnScreen, setReturnScreen] = useState<Screen>("home");
  const [resultsBack, setResultsBack] = useState<Screen>("home");
  const [compareBack, setCompareBack] = useState<Screen>("results");
  const [chooseQuery, setChooseQuery] = useState("");
  // Typed searches: an ISBN goes straight to the analysis; a title opens "Which book?".
  const findBook = (query: string) => {
    if (isIsbn(query)) { startBookAnalysis(query); return; }
    setChooseQuery(query);
    setScreen("choose");
  };

  // A saved result opens straight away: no lookup and no new analysis.
  const openSaved = (entry: HistoryEntry, from: Screen) => {
    setBook(entry.book);
    setAnalysis(entry.analysis);
    setAnalysisError(null);
    setResultsBack(from);
    setScreen("results");
  };
  const openCompare = (from: Screen) => {
    if (from === "results" && book && analysis) addToCompare(entryKey(book));
    setCompareBack(from);
    setScreen("compare");
  };

  // The lookup + analysis for the current query. It starts as soon as the query is
  // known (even while a guest is still on the setup screen); the loading screen
  // only waits for it to finish.
  const jobRef = useRef<{ id: number; promise: Promise<AnalysisOutcome> } | null>(null);

  const runAnalysis = (query: string, chosen?: Book) => {
    const id = (jobRef.current?.id ?? 0) + 1;
    const isCurrent = () => jobRef.current?.id === id;
    setLoadingStep(0);
    const promise = (async (): Promise<AnalysisOutcome> => {
      // The human check runs alongside the book lookup, so it adds little or no waiting.
      const humanToken = getHumanToken();
      let found: Book | null = chosen ?? null;
      try {
        if (!found) found = await lookupBook(query);
      } catch {
        return { kind: "lookupFailed", message: "The book catalog isn’t reachable. Check your connection and try again." };
      }
      if (!found) return { kind: "lookupFailed", message: `No book matched “${query}”. Check the spelling or try the ISBN.` };
      if (isCurrent()) setLoadingStep(1);
      try {
        return { kind: "done", book: found, analysis: await analyzeBook(found, await humanToken), error: null };
      } catch (error) {
        return { kind: "done", book: found, analysis: null, error: error instanceof Error ? error.message : "The analysis service isn’t reachable right now." };
      }
    })();
    jobRef.current = { id, promise };
  };

  // query: an ISBN or "title author". No query runs the built-in sample result.
  const startBookAnalysis = (query?: string, chosen?: Book) => {
    setPendingQuery(query ?? null);
    setLookupError(null);
    if (query) runAnalysis(query, chosen); else jobRef.current = null;
    setReturnScreen(screen === "bookstore" ? "bookstore" : "home");
    try {
      const isAuthenticated = window.localStorage.getItem("pageclarity-authenticated") === "true";
      const profiles = JSON.parse(window.localStorage.getItem("pageclarity-profiles") || "[]");
      setScreen(!isAuthenticated || profiles.length === 0 ? "guestSetup" : "loading");
    } catch {
      setScreen("guestSetup");
    }
  };

  const signOut = () => {
    // Keep the last picked child, so logging back in shows them again.
    window.localStorage.removeItem("pageclarity-authenticated");
    window.sessionStorage.removeItem("pageclarity-guest-context");
    setScreen("home");
  };

  useEffect(() => {
    if (screen !== "loading") return;
    if (!pendingQuery) {
      setBook(null);
      setAnalysis(null);
      setLoadingStep(1);
      const timer = window.setTimeout(() => setScreen("results"), 2200);
      return () => window.clearTimeout(timer);
    }
    if (!jobRef.current) runAnalysis(pendingQuery);
    const job = jobRef.current!;
    let cancelled = false;
    job.promise.then((outcome) => {
      if (cancelled || jobRef.current?.id !== job.id) return;
      if (outcome.kind === "lookupFailed") { setLookupError(outcome.message); return; }
      setBook(outcome.book);
      setAnalysis(outcome.analysis);
      setAnalysisError(outcome.error);
      if (outcome.analysis) {
        saveToHistory(outcome.book, outcome.analysis);
        // Books scanned in the bookstore camera collect in the compare tray.
        if (returnScreen === "bookstore") addToCompare(entryKey(outcome.book));
      }
      setResultsBack(returnScreen);
      setScreen("results");
    });
    return () => { cancelled = true; };
  }, [screen, pendingQuery, returnScreen]);

  const retryAnalysis = () => {
    if (!book) return;
    const query = book.isbn || `${book.title} ${book.authors.join(" ")}`;
    setPendingQuery(query);
    runAnalysis(query);
    setScreen("loading", { replace: true });
  };

  useEffect(() => {
    try {
      const prefs: AccessibilityPrefs = JSON.parse(window.localStorage.getItem("pageclarity-accessibility") || "{}");
      const root = document.documentElement;
      root.classList.toggle("large-text", Boolean(prefs.largeText));
      root.classList.toggle("reduced-motion", Boolean(prefs.reducedMotion));
      root.classList.toggle("high-contrast", Boolean(prefs.highContrast));
      root.classList.toggle("screen-reader-detail", Boolean(prefs.screenReader));
    } catch {
      // Keep platform defaults if stored accessibility preferences are invalid.
    }
  }, []);

  return (
    <div className="app-shell">
      <div className="phone">
        {screen === "home" && <><Home onSearch={startBookAnalysis} onFind={findBook} onProfile={() => setScreen("settings")} onBookstore={() => setScreen("bookstore")} onLogin={() => setScreen("login")} onSignup={() => setScreen("signup")} navigate={setScreen} /></>}
        {screen === "choose" && <BookChooser query={chooseQuery} onBack={() => goBack()} onPick={(picked) => startBookAnalysis(`${picked.title} ${picked.authors[0] || ""}`.trim(), picked)} onLookupAnyway={() => startBookAnalysis(chooseQuery)} />}
        {screen === "guestSetup" && <GuestSetup onBack={() => goBack()} onContinue={() => setScreen("loading")} />}
        {screen === "loading" && <Loading step={loadingStep} error={lookupError} onBack={() => { setLookupError(null); goBack(returnScreen); }} />}
        {screen === "results" && <Results navigate={setScreen} book={book} analysis={analysis} analysisError={analysisError} onRetry={retryAnalysis} onBack={() => goBack(resultsBack)} onScan={() => setScreen("bookstore")} onCompare={() => openCompare("results")} onFlag={() => { setContactContext("review"); setScreen("contact"); }} />}
        {screen === "history" && <History navigate={setScreen} onOpen={(entry) => openSaved(entry, "history")} />}
        {screen === "settings" && <SettingsOverview navigate={setScreen} addProfile={() => { setEditingProfileId(null); setScreen("profile"); }} editProfile={(id) => { setEditingProfileId(id); setScreen("profile"); }} onLogin={() => setScreen("login")} onSignup={() => setScreen("signup")} onSignOut={signOut} />}
        {screen === "profile" && <ProfileEditor navigate={setScreen} editId={editingProfileId} />}
        {screen === "accessibility" && <AccessibilitySettings onBack={() => goBack("settings")} />}
        {screen === "privacy" && <PrivacySettings onBack={() => goBack("settings")} onManageProfiles={() => setScreen("settings")} onAccountDeleted={() => setScreen("home")} onContact={() => { setContactContext("general"); setScreen("contact"); }} onPolicy={() => setScreen("privacyPolicy")} />}
        {screen === "privacyPolicy" && <PrivacyPolicy onBack={() => goBack("privacy")} />}
        {screen === "sources" && <SourcesMethodology onBack={() => goBack("settings")} onFlag={() => { setContactContext("review"); setScreen("contact"); }} />}
        {screen === "contact" && <ContactPage context={contactContext} onBack={() => goBack(contactContext === "review" ? "sources" : "privacy")} />}
        {screen === "login" && <AuthScreen mode="login" onBack={() => goBack("settings")} onSwitch={() => setScreen("signup")} onComplete={() => setScreen("settings")} />}
        {screen === "signup" && <AuthScreen mode="signup" onBack={() => goBack("settings")} onSwitch={() => setScreen("login")} onComplete={() => setScreen("settings")} />}
        {screen === "bookstore" && <BookstoreMode onBack={() => goBack()} onResults={() => (book ? setScreen("results") : startBookAnalysis())} onCompare={() => openCompare("bookstore")} onFound={startBookAnalysis} />}
        {screen === "compare" && <Compare onBack={() => goBack(compareBack)} onScan={() => setScreen("bookstore")} onOpen={(entry) => openSaved(entry, "compare")} />}
      </div>
    </div>
  );
}

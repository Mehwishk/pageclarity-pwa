-- PageClarity: saved book analyses. Run once in Supabase -> SQL Editor.
-- Holds book details and AI analyses only; no child or parent data.

create table if not exists public.book_analyses (
  book_key   text primary key,          -- normalized "title|author", shared by all editions
  title      text not null,
  author     text,
  isbn       text,                      -- the edition first analyzed, for reference
  analysis   jsonb not null,
  model      text not null,
  source     text not null default 'live' check (source in ('live', 'batch')),
  created_at timestamptz not null default now()
);

-- Row level security on, with no policies: only the server (service role key)
-- can read or write. The browser never talks to this table directly.
alter table public.book_analyses enable row level security;

-- Parent reports that a saved analysis looks wrong. Reports never change a result
-- automatically: they are reviewed (npm run reports) and a book is re-checked when
-- several reports agree. No names, emails, IP addresses or child details are stored.
create table if not exists public.book_reports (
  id         bigint generated always as identity primary key,
  book_key   text not null,             -- same key as book_analyses
  title      text not null,
  author     text,
  category   text not null,
  reason     text not null check (reason in ('too_high', 'too_low', 'wrong_details', 'missing')),
  note       text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists book_reports_book_key on public.book_reports (book_key);
alter table public.book_reports enable row level security;

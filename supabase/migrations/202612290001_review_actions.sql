-- NULL means the client did not record actions. No backfill of past attempts.
alter table public.vocab_attempts
  add column if not exists review_action text
    check (review_action in ('none', 'hint', 'skip')),
  add column if not exists review_token uuid;

create unique index if not exists vocab_attempts_review_token
  on public.vocab_attempts (review_token) where review_token is not null;

notify pgrst, 'reload schema';

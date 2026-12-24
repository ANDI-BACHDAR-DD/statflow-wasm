-- Answers of the AI reviewer, kept for a month. The key is a hash of everything that was asked: the model's instructions,
-- the language and the result. The same question is then answered without asking Google again, and nobody can look up an
-- answer without already having the result it is about.
create table statflow_private.ai_answers (
  key        text primary key check (length(key) between 20 and 100),
  answer     jsonb not null check (octet_length(answer::text) <= 32768),
  created_at timestamptz not null default now()
);
create index on statflow_private.ai_answers (created_at);
alter table statflow_private.ai_answers enable row level security;

create function statflow_private.ai_answer(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select answer from statflow_private.ai_answers where key = p_key and created_at > now() - interval '30 days'
$$;
create function statflow_private.keep_ai_answer(p_key text, p_answer jsonb) returns void
language sql security definer set search_path = '' as $$
  delete from statflow_private.ai_answers where created_at < now() - interval '30 days';
  insert into statflow_private.ai_answers (key, answer) values (p_key, p_answer)
  on conflict (key) do update set answer = excluded.answer, created_at = now();
$$;

revoke execute on function statflow_private.ai_answer(text), statflow_private.keep_ai_answer(text, jsonb) from public;
grant execute on function statflow_private.ai_answer(text), statflow_private.keep_ai_answer(text, jsonb) to statflow_app;

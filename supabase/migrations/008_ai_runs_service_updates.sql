-- The Edge Function inserts ai_runs with the caller's JWT, then finalizes
-- the row with service_role because authenticated users have no UPDATE policy.
grant select (id), update (status, output, model, prompt_version, tokens_in, tokens_out, latency_ms, error, completed_at)
  on table public.ai_runs to service_role;

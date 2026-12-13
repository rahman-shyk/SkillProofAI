import type { Answer, Check } from "./scoring.ts";

export interface TaskForChecks {
  id: string;
  task_type: string;
  language: string | null;
  prompt: string;
  checks: Check[];
}

export interface RunnerCheckResult {
  name: string;
  passed: boolean;
  verified: boolean;
  reason?: string;
}

interface SandboxResponse {
  checks: Array<{ id: string; passed: boolean; reason?: string }>;
}

function unverified(checks: Check[], reason = "No trusted code sandbox is configured.") {
  return checks.map(check => ({
    name: check.name,
    passed: false,
    verified: false,
    reason,
  }));
}

function validSandboxResponse(value: unknown): value is SandboxResponse {
  if (!value || typeof value !== "object" || !Array.isArray((value as SandboxResponse).checks)) return false;
  return (value as SandboxResponse).checks.every(result =>
    result && typeof result.id === "string" && typeof result.passed === "boolean"
    && (result.reason === undefined || typeof result.reason === "string"));
}

/**
 * JUDGE0_URL is an optional trusted adapter, not an arbitrary code runner.
 * It accepts the task/answer/check JSON below and returns results keyed by check id.
 * Keep any provider-specific Judge0 protocol translation inside that adapter.
 */
export async function runChecks(
  task: TaskForChecks,
  answer: Answer,
  signal?: AbortSignal,
): Promise<RunnerCheckResult[]> {
  const checks = task.checks.filter(check => check.check_type === "unit_test" || check.check_type === "lint");
  if (!checks.length) return [];
  const endpoint = Deno.env.get("JUDGE0_URL");
  if (!endpoint) return unverified(checks);

  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return unverified(checks, "The configured sandbox URL must use HTTPS.");
    }
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        task: {
          id: task.id,
          task_type: task.task_type,
          language: task.language,
          prompt: task.prompt,
        },
        answer: {
          answer_text: answer.answer_text ?? null,
          answer_code: answer.answer_code ?? null,
          language: answer.language ?? task.language,
          repo_url: answer.repo_url ?? null,
        },
        checks: checks.map(check => ({
          id: check.id,
          name: check.name,
          check_type: check.check_type,
          spec: check.spec,
        })),
      }),
    });
    if (!response.ok) return unverified(checks, "The configured sandbox could not verify these checks.");
    const payload: unknown = await response.json();
    if (!validSandboxResponse(payload)) return unverified(checks, "The configured sandbox returned invalid results.");
    const resultsById = new Map(payload.checks.map(result => [result.id, result]));
    return checks.map(check => {
      const result = resultsById.get(check.id);
      return result
        ? { name: check.name, passed: result.passed, verified: true, reason: result.reason }
        : { name: check.name, passed: false, verified: false, reason: "The sandbox did not return this check." };
    });
  } catch {
    return unverified(checks, signal?.aborted
      ? "The sandbox exceeded the task time budget."
      : "The configured sandbox could not verify these checks.");
  }
}

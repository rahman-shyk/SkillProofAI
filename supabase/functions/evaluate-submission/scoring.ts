export type CheckType = "mcq_answer" | "keyword" | "output_match" | "unit_test" | "lint";

export interface Answer {
  answer_text?: string | null;
  answer_code?: string | null;
  language?: string | null;
  selected_options?: unknown;
  repo_url?: string | null;
  files?: Array<{ file_name?: string; id?: string }> | null;
  file_text?: string | null;
}

export interface Check {
  id: string;
  name: string;
  check_type: CheckType;
  spec: Record<string, unknown>;
  points: number;
}

export interface Criterion {
  criterion_id: string;
  name: string;
  description: string;
  max_points: number;
}

export interface CheckResult {
  name: string;
  check_type: CheckType;
  passed: boolean;
  verified: boolean;
  points: number;
  reason?: string;
}

export interface CriterionResult {
  criterion_id: string;
  score: number;
  rationale: string;
}

export interface AiCheckResult {
  name: string;
  passed: boolean;
  reason: string;
}

export interface TaskScoreInput {
  maxPoints: number;
  answer: Answer;
  checks: CheckResult[];
  criteria: Criterion[];
  criterionResults: CriterionResult[];
  aiCheckResults: AiCheckResult[];
  aiFailed: boolean;
  noAnswer?: boolean;
}

export interface TaskScore {
  score: number;
  auto_score: number;
  ai_score: number;
  checks_passed: number;
  checks_total: number;
  criteria: CriterionResult[];
  checkResults: CheckResult[];
  unverified: string[];
  details: Record<string, unknown>;
}

export function hasSubmittedAnswer(answer: Answer): boolean {
  const hasText = Boolean(answer.answer_text?.trim() || answer.answer_code?.trim());
  const hasSelection = Array.isArray(answer.selected_options) && answer.selected_options.length > 0;
  const hasFile = Array.isArray(answer.files) && answer.files.length > 0;
  return hasText || hasSelection || hasFile;
}

function textForKeyword(answer: Answer): string {
  if (answer.answer_code?.trim()) return answer.answer_code;
  if (answer.answer_text?.trim()) return answer.answer_text;
  return answer.file_text ?? "";
}

function isPlainTextOutput(answer: Answer): boolean {
  const hasOtherAnswer = Boolean(answer.answer_code?.trim())
    || (Array.isArray(answer.selected_options) && answer.selected_options.length > 0)
    || (Array.isArray(answer.files) && answer.files.length > 0 && !answer.file_text?.trim());
  return !hasOtherAnswer && Boolean(answer.answer_text?.trim() || answer.file_text?.trim());
}

function stringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some(item => typeof item !== "string")) return null;
  return value;
}

export function evaluateDeterministicCheck(check: Check, answer: Answer): CheckResult | null {
  const base = { name: check.name, check_type: check.check_type, points: check.points };

  if (check.check_type === "mcq_answer") {
    const correct = stringArray(check.spec.correct);
    const selected = stringArray(answer.selected_options);
    if (!correct || !selected) {
      return { ...base, passed: false, verified: true, reason: "Invalid answer or check configuration." };
    }
    const expectedSet = new Set(correct);
    const selectedSet = new Set(selected);
    const passed = expectedSet.size === selectedSet.size && [...expectedSet].every(id => selectedSet.has(id));
    return { ...base, passed, verified: true };
  }

  if (check.check_type === "keyword") {
    const mustInclude = stringArray(check.spec.must_include) ?? [];
    const mustNotInclude = stringArray(check.spec.must_not_include) ?? [];
    const caseSensitive = check.spec.case_sensitive === true;
    const text = textForKeyword(answer);
    const value = caseSensitive ? text : text.toLowerCase();
    const normalize = (item: string) => caseSensitive ? item : item.toLowerCase();
    const missing = mustInclude.filter(item => !value.includes(normalize(item)));
    const forbidden = mustNotInclude.filter(item => value.includes(normalize(item)));
    const passed = missing.length === 0 && forbidden.length === 0;
    return {
      ...base,
      passed,
      verified: true,
      reason: passed ? undefined : [
        missing.length ? `Missing required terms: ${missing.join(", ")}.` : "",
        forbidden.length ? `Contains disallowed terms: ${forbidden.join(", ")}.` : "",
      ].filter(Boolean).join(" "),
    };
  }

  if (check.check_type === "output_match") {
    if (!isPlainTextOutput(answer)) return null;
    const expected = typeof check.spec.expected === "string" ? check.spec.expected : "";
    const actual = answer.answer_text?.trim() || answer.file_text?.trim() || "";
    const passed = actual === expected.trim();
    return { ...base, passed, verified: true };
  }

  return null;
}

export function roundToTwo(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function answerTextLength(answer: Answer): number {
  return (answer.answer_code?.trim() || answer.answer_text?.trim() || answer.file_text?.trim() || "").length;
}

export function calculateTaskScore(input: TaskScoreInput): TaskScore {
  const maxPoints = Math.max(0, input.maxPoints);
  const aiCheckByName = new Map(input.aiCheckResults.map(result => [result.name, result]));
  const checkResults = input.checks.map(check => {
    if (check.verified) return check;
    const aiResult = aiCheckByName.get(check.name);
    return aiResult
      ? { ...check, passed: aiResult.passed, reason: aiResult.reason }
      : check;
  });
  const unverified = input.checks.filter(check => !check.verified).map(check => check.name);

  const criteriaById = new Map(input.criterionResults.map(result => [result.criterion_id, result]));
  const criteria = input.criteria.map(criterion => {
    const result = criteriaById.get(criterion.criterion_id);
    return {
      criterion_id: criterion.criterion_id,
      score: clamp(result?.score ?? 0, 0, criterion.max_points),
      rationale: result?.rationale ?? (input.noAnswer ? "No answer submitted." : "No score returned for this criterion."),
    };
  });

  if (input.noAnswer) {
    return {
      score: 0,
      auto_score: 0,
      ai_score: 0,
      checks_passed: 0,
      checks_total: checkResults.length,
      criteria: criteria.map(criterion => ({ ...criterion, score: 0 })),
      checkResults: checkResults.map(check => ({ ...check, passed: false })),
      unverified,
      details: { unverified, ai_failed: false },
    };
  }

  const autoChecks = checkResults.filter(check => check.verified);
  const autoTotal = autoChecks.reduce((sum, check) => sum + check.points, 0);
  const autoEarned = autoChecks.reduce((sum, check) => sum + (check.passed ? check.points : 0), 0);
  const autoExists = autoTotal > 0;
  const autoRatio = autoExists ? autoEarned / autoTotal : 0;

  const aiChecks = checkResults.filter(check => !check.verified);
  const aiCheckTotal = aiChecks.reduce((sum, check) => sum + check.points, 0);
  const aiCheckEarned = aiChecks.reduce((sum, check) => sum + (check.passed ? check.points : 0), 0);
  const rubricTotal = input.criteria.reduce((sum, criterion) => sum + criterion.max_points, 0);
  const rubricEarned = criteria.reduce((sum, criterion) => sum + criterion.score, 0);
  const aiTotal = aiCheckTotal + rubricTotal;
  const aiExists = aiTotal > 0;
  const aiRatio = aiExists && !input.aiFailed ? (aiCheckEarned + rubricEarned) / aiTotal : 0;
  const bothParts = autoExists && aiExists;
  const autoWeight = autoExists ? (bothParts ? 0.5 : 1) : 0;
  const aiWeight = aiExists ? (bothParts ? 0.5 : 1) : 0;

  let autoScore = maxPoints * autoRatio * autoWeight;
  let aiScore = maxPoints * aiRatio * aiWeight;
  let score = clamp(autoScore + aiScore, 0, maxPoints);
  const textLength = answerTextLength(input.answer);
  const shortAnswerCap = textLength > 0 && textLength < 20;
  if (shortAnswerCap && score > maxPoints * 0.2) {
    const factor = (maxPoints * 0.2) / score;
    score = maxPoints * 0.2;
    autoScore *= factor;
    aiScore *= factor;
    for (const criterion of criteria) criterion.score *= factor;
  }

  const roundedChecks = checkResults.map(check => ({
    ...check,
    points: roundToTwo(check.points),
  }));
  return {
    score: roundToTwo(score),
    auto_score: roundToTwo(autoScore),
    ai_score: roundToTwo(aiScore),
    checks_passed: roundedChecks.filter(check => check.passed).length,
    checks_total: roundedChecks.length,
    criteria: criteria.map(criterion => ({ ...criterion, score: roundToTwo(criterion.score) })),
    checkResults: roundedChecks,
    unverified,
    details: {
      unverified,
      ai_failed: input.aiFailed,
      short_answer_cap: shortAnswerCap,
      check_results: roundedChecks.map(check => ({
        name: check.name,
        passed: check.passed,
        verified: check.verified,
        ...(check.reason ? { reason: check.reason } : {}),
      })),
    },
  };
}

export function advisoryBand(percentage: number): "strong" | "good" | "mixed" | "weak" {
  if (percentage >= 85) return "strong";
  if (percentage >= 70) return "good";
  if (percentage >= 50) return "mixed";
  return "weak";
}

export function calculateConfidence(unverified: boolean, aiFailed: boolean, unansweredTasks: number): number {
  return roundToTwo(Math.max(
    0.2,
    0.9 - (unverified ? 0.15 : 0) - (aiFailed ? 0.2 : 0) - Math.max(0, unansweredTasks) * 0.1,
  ));
}

export function evaluationMethod(llmUsed: boolean, deterministicCheckCount: number): "automated" | "ai" | "hybrid" {
  if (!llmUsed) return "automated";
  if (deterministicCheckCount === 0) return "ai";
  return "hybrid";
}

export interface TaskSkillLink {
  task_id: string;
  skill_id: string;
  weight: number;
}

export interface SkillScoreInput extends TaskSkillLink {
  score: number;
  max_score: number;
  evidence: string;
}

export function aggregateSkills(links: TaskSkillLink[], taskScores: Map<string, { score: number; max_score: number; evidence: string }>) {
  const accumulators = new Map<string, { weighted: number; weights: number; evidence: string }>();
  for (const link of links) {
    const task = taskScores.get(link.task_id);
    if (!task || task.max_score <= 0) continue;
    const current = accumulators.get(link.skill_id) ?? { weighted: 0, weights: 0, evidence: "" };
    current.weighted += link.weight * (task.score / task.max_score) * 100;
    current.weights += link.weight;
    if (!current.evidence && task.evidence) current.evidence = task.evidence;
    accumulators.set(link.skill_id, current);
  }
  return [...accumulators.entries()].map(([skill_id, value]) => ({
    skill_id,
    score: roundToTwo(value.weighted / value.weights),
    evidence: value.evidence,
  }));
}

export interface InsightSource {
  strengths: string[];
  improvements: string[];
  risks: string[];
}

export function aggregateInsights(sources: InsightSource[]) {
  const insights: Array<{ kind: "strength" | "improvement" | "risk"; skill_id: null; body: string; position: number }> = [];
  const groups = [
    { kind: "strength" as const, key: "strengths" as const, limit: 5 },
    { kind: "improvement" as const, key: "improvements" as const, limit: 5 },
    { kind: "risk" as const, key: "risks" as const, limit: 3 },
  ];
  for (const group of groups) {
    const seen = new Set<string>();
    for (const source of sources) {
      for (const raw of source[group.key]) {
        const body = raw.trim();
        const normalized = body.toLowerCase();
        if (!body || seen.has(normalized)) continue;
        seen.add(normalized);
        insights.push({ kind: group.kind, skill_id: null, body, position: insights.length + 1 });
        if (seen.size >= group.limit) break;
      }
      if (seen.size >= group.limit) break;
    }
  }
  return insights;
}

export function fallbackSummary(strengths: string[], improvements: string[]): string {
  const positive = strengths.slice(0, 2).join("; ");
  const next = improvements.slice(0, 2).join("; ");
  const observation = [
    positive ? `The work showed ${positive}` : "The submission was reviewed against the assessment criteria",
    next ? `and could improve through ${next}` : "",
  ].filter(Boolean).join(" ");
  return `${observation}. These are observations about the submitted work, not a hiring recommendation.`;
}

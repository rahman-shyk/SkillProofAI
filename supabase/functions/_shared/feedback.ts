import { callLLM, type LlmResult } from "./llm.ts";

export interface DraftFeedbackInput {
  jobTitle: string;
  assessmentTitle: string;
  strengths: string[];
  improvements: string[];
  onUsage?: (result: Pick<LlmResult, "model" | "tokensIn" | "tokensOut">) => void;
}

export async function draftFeedback({
  jobTitle,
  assessmentTitle,
  strengths,
  improvements,
  onUsage,
}: DraftFeedbackInput): Promise<string> {
  const result = await callLLM({
    system: [
      "Write a concise, encouraging candidate-facing assessment feedback draft.",
      "Be specific and actionable. Do not include numeric scores, comparisons with other candidates, a hiring decision, recommendations, or internal notes.",
      "Keep the feedback under 180 words. Output plain text only.",
    ].join(" "),
    user: [
      `Position: ${jobTitle || "Position"}`,
      `Assessment: ${assessmentTitle || "Skills assessment"}`,
      `Observed strengths: ${strengths.length ? strengths.join("; ") : "No specific strengths were identified."}`,
      `Areas to develop: ${improvements.length ? improvements.join("; ") : "No specific improvements were identified."}`,
    ].join("\n"),
    maxOutputTokens: 512,
    timeoutMs: 15_000,
  });
  onUsage?.({ model: result.model, tokensIn: result.tokensIn, tokensOut: result.tokensOut });
  const feedback = result.text.trim().replace(/^["']|["']$/g, "");
  const words = feedback.split(/\s+/).filter(Boolean);
  if (!feedback || words.length >= 180) {
    throw new Error("The AI feedback draft did not meet the length requirements.");
  }
  if (/\b(recommend|hire|hiring|reject|rejection|shortlist|offer|decision|internal notes?)\b/i.test(feedback)) {
    throw new Error("The AI feedback draft included an internal hiring decision.");
  }
  if (/\b(other candidates?|compared to|comparison)\b/i.test(feedback)) {
    throw new Error("The AI feedback draft compared candidates.");
  }
  if (/\b(?:score|points?)\s*(?::|is|of)?\s*\d+(?:\.\d+)?\b|\b\d+(?:\.\d+)?\s*(?:%|\/\s*10|points?\b|score\b)/i.test(feedback)) {
    throw new Error("The AI feedback draft included a numeric score.");
  }
  return feedback;
}

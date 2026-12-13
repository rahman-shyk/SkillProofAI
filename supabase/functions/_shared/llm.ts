export type ThinkingLevel = "LOW" | "MEDIUM" | "HIGH" | "XHIGH";

export interface LlmResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  model: string;
}

interface CallLlmOptions {
  system: string;
  user: string;
  maxOutputTokens: number;
  json?: boolean;
  thinking?: ThinkingLevel;
  timeoutMs?: number;
  signal?: AbortSignal;
}

// check_type specs: unit_test {language,test_code,function_name}; output_match {input,expected,trim:true};
// lint {rules:[...]}; mcq_answer {correct:[ids]}; keyword {must_include:[],must_not_include:[],case_sensitive:false}.
function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function getThinkingLevel(value?: ThinkingLevel): ThinkingLevel {
  const configured = value ?? Deno.env.get("AI_THINKING_LEVEL") ?? "HIGH";
  const validLevels: string[] = ["LOW", "MEDIUM", "HIGH", "XHIGH"];
  if (!validLevels.includes(configured)) {
    throw new Error("AI_THINKING_LEVEL must be LOW, MEDIUM, HIGH, or XHIGH.");
  }
  return configured as ThinkingLevel;
}

export async function callLLM(options: CallLlmOptions): Promise<LlmResult> {
  const provider = Deno.env.get("AI_PROVIDER");
  if (provider !== "gemini") {
    throw new Error(`Unsupported AI_PROVIDER "${provider ?? ""}". Set AI_PROVIDER=gemini.`);
  }
  const apiKey = requiredEnv("AI_API_KEY");
  const model = requiredEnv("AI_MODEL");
  const thinkingLevel = getThinkingLevel(options.thinking);
  const requestBody = {
    systemInstruction: { parts: [{ text: options.system }] },
    contents: [{ role: "user", parts: [{ text: options.user }] }],
    generationConfig: {
      maxOutputTokens: options.maxOutputTokens,
      ...(options.json ? { responseMimeType: "application/json" } : {}),
      thinkingConfig: { thinkingLevel },
    },
  };
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const started = Date.now();
  let response: Response | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (options.signal?.aborted) throw new Error("The AI request exceeded its time budget.");
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? 60_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const abortWithCaller = () => controller.abort();
    options.signal?.addEventListener("abort", abortWithCaller, { once: true });
    if (options.signal?.aborted) controller.abort();
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) throw new Error(`The AI request timed out after ${Math.ceil(timeoutMs / 1000)} seconds.`);
      throw new Error(`The AI provider could not be reached: ${error instanceof Error ? error.message : "network error"}`);
    } finally {
      clearTimeout(timeoutId);
      options.signal?.removeEventListener("abort", abortWithCaller);
    }

    if (response.ok || (response.status !== 429 && response.status < 500) || attempt === 1) break;
    await new Promise(resolve => setTimeout(resolve, 750 * (attempt + 1)));
  }

  if (!response) throw new Error("The AI provider returned no response.");
  let payload: Record<string, unknown>;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`The AI provider returned an unreadable response (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    const message = (payload.error as { message?: string } | undefined)?.message;
    if (response.status === 429) throw new Error(`AI provider rate limit reached (429). ${message ?? "Try again shortly."}`);
    throw new Error(`AI provider request failed (HTTP ${response.status}). ${message ?? "Try again later."}`);
  }

  const promptFeedback = payload.promptFeedback as { blockReason?: string } | undefined;
  if (promptFeedback?.blockReason) {
    throw new Error(`The AI provider blocked this request (${promptFeedback.blockReason}). Review the job details and try again.`);
  }
  const candidates = payload.candidates as Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }> | undefined;
  const candidate = candidates?.[0];
  if (candidate?.finishReason === "SAFETY") throw new Error("The AI response was blocked by safety filters. Adjust the instructions and try again.");
  if (candidate?.finishReason === "MAX_TOKENS") throw new Error("The AI response exceeded its output limit. Try generating fewer tasks.");
  const text = candidate?.content?.parts?.filter(part => part.thought !== true)
    .map(part => part.text ?? "").join("").trim();
  if (!text) throw new Error("The AI provider returned no assessment content.");
  const usage = payload.usageMetadata as { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
  return {
    text,
    tokensIn: usage?.promptTokenCount ?? 0,
    tokensOut: usage?.candidatesTokenCount ?? 0,
    latencyMs: Date.now() - started,
    model,
  };
}

export function extractJson(text: string): unknown {
  const cleaned = text.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("The AI response was not valid JSON. Please regenerate the assessment.");
  }
}

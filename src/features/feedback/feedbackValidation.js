const FEEDBACK_CHAR_LIMIT = 5000;

export function feedbackWordCount(text) {
  return String(text ?? "").trim().split(/\s+/).filter(Boolean).length;
}

export function checkFeedback(text) {
  const body = String(text ?? "");
  const warnings = [];
  if (/\b\d+(?:\.\d+)?\s*%|\b\d+(?:\.\d+)?\s+percent(?:age)?\b/i.test(body)
    || /\b\d+(?:\.\d+)?\s*\/\s*10\b/i.test(body)) {
    warnings.push("Contains a percentage or numeric score.");
  }
  if (/\b(?:hire|reject(?:ed)?|offer)\b/i.test(body)) {
    warnings.push("Contains hiring-decision language.");
  }
  if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(body)) {
    warnings.push("Contains an email address.");
  }
  if (feedbackWordCount(body) < 40) {
    warnings.push("Shorter than 40 words.");
  }
  return warnings;
}

export function validateFeedbackDraft(text) {
  const body = String(text ?? "");
  if (!body.trim()) throw new Error("Write feedback before saving or releasing it.");
  if (body.length > FEEDBACK_CHAR_LIMIT) throw new Error("Feedback must be 5,000 characters or fewer.");
  return body.trim();
}

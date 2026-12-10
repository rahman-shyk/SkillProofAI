export function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatScore(value) {
  const score = Number(value);
  return Number.isFinite(score) ? `${score}%` : "—";
}

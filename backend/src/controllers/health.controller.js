export function getHealth(req, res) {
  res.status(200).json({
    success: true,
    message: "SkillProof AI API is running.",
    timestamp: new Date().toISOString(),
  });
}

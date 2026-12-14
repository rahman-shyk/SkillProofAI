function raise(error) {
  if (error.code === "42501") throw new Error("You don't have permission to manage candidate feedback.");
  if (error.code === "P0001") throw new Error(error.message);
  if (error.code === "23505") throw new Error("Feedback already exists for this evaluation.");
  throw error;
}

export async function getFeedback(supabase, evaluationId) {
  const { data, error } = await supabase.from("candidate_feedback")
    .select("id,evaluation_id,body,status,released_by,released_at,created_at,updated_at")
    .eq("evaluation_id", evaluationId).maybeSingle();
  if (error) raise(error);
  if (!data?.released_by) return data ?? null;

  const { data: reviewer, error: reviewerError } = await supabase.from("profiles")
    .select("full_name").eq("id", data.released_by).maybeSingle();
  if (reviewerError) raise(reviewerError);
  return { ...data, released_by_name: reviewer?.full_name ?? "Former team member" };
}

export async function saveFeedbackDraft(supabase, evaluationId, body) {
  const { data: existing, error: lookupError } = await supabase.from("candidate_feedback")
    .select("id,status").eq("evaluation_id", evaluationId).maybeSingle();
  if (lookupError) raise(lookupError);
  if (existing?.status === "released") {
    throw new Error("Unrelease this feedback before editing it.");
  }
  const { data, error } = await supabase.from("candidate_feedback")
    .upsert({ evaluation_id: evaluationId, body: String(body ?? ""), status: "draft" }, {
      onConflict: "evaluation_id",
    })
    .select("id,evaluation_id,body,status,released_by,released_at,created_at,updated_at")
    .single();
  if (error) raise(error);
  return data;
}

export async function releaseFeedback(supabase, feedbackId) {
  const { data, error } = await supabase.from("candidate_feedback")
    .update({ status: "released" })
    .eq("id", feedbackId).eq("status", "draft")
    .select("id,evaluation_id,body,status,released_by,released_at,created_at,updated_at")
    .maybeSingle();
  if (error) raise(error);
  if (!data) throw new Error("This draft has changed. Refresh the page and try again.");
  return data;
}

export async function unreleaseFeedback(supabase, feedbackId) {
  const { data, error } = await supabase.from("candidate_feedback")
    .update({ status: "draft" })
    .eq("id", feedbackId).eq("status", "released")
    .select("id,evaluation_id,body,status,released_by,released_at,created_at,updated_at")
    .maybeSingle();
  if (error) raise(error);
  if (!data) throw new Error("This feedback is no longer released. Refresh the page and try again.");
  return data;
}

export async function regenerateFeedback(supabase, evaluationId) {
  const { data, error } = await supabase.functions.invoke("draft-feedback", {
    body: { evaluation_id: evaluationId },
  });
  if (error) {
    let message = error.message || "Could not generate feedback.";
    if (error.context && typeof error.context.json === "function") {
      try {
        const response = await error.context.json();
        if (typeof response?.error === "string") message = response.error;
      } catch {
        message = error.message || "Could not generate feedback.";
      }
    }
    throw new Error(message);
  }
  if (typeof data?.body !== "string" || !data.body.trim()) {
    throw new Error("The feedback service returned an empty draft.");
  }
  return data.body;
}

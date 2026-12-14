function unwrap({ data, error }) {
  if (error?.code === "42501") throw new Error("You don't have permission");
  if (error) throw error;
  return data;
}

export async function listNotifications(supabase, userId) {
  return unwrap(await supabase.from("notifications")
    .select("id, type, title, entity_id, created_at, read_at")
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .limit(30));
}

export async function setNotificationRead(supabase, userId, id) {
  return unwrap(await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("recipient_id", userId).eq("id", id).is("read_at", null));
}

export async function setAllNotificationsRead(supabase, userId) {
  return unwrap(await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("recipient_id", userId).is("read_at", null));
}

export async function getNotificationTarget(supabase, notification) {
  if (notification.type === "feedback.released") return "/candidate/results";
  if (notification.type === "submission.completed") return "/evaluations";
  if (notification.type === "evaluation.ready") {
    const { data, error } = await supabase.from("v_application_overview")
      .select("application_id").eq("evaluation_id", notification.entity_id).maybeSingle();
    if (error) throw error;
    return data ? `/reports/${data.application_id}` : "/evaluations";
  }
  return null;
}

export function notificationLabel(type) {
  const labels = {
    "submission.completed": "Assessment submitted",
    "evaluation.ready": "Evaluation ready",
    "feedback.released": "Feedback released",
  };
  return labels[type] || "Workspace notification";
}

function throwApiError(error) {
  if (error.code === "42501") throw new Error("You don't have permission to make this change.");
  throw error;
}

export async function updateProfile(supabase, profileId, changes) {
  const allowed = ["full_name", "phone", "timezone"];
  const update = Object.fromEntries(Object.entries(changes).filter(([key]) => allowed.includes(key)));
  const { error } = await supabase.from("profiles").update(update).eq("id", profileId);
  if (error) throwApiError(error);
}

export async function updateLastSeen(supabase, profileId) {
  const { error } = await supabase.from("profiles")
    .update({ last_seen_at: new Date().toISOString() }).eq("id", profileId);
  if (error) throwApiError(error);
}

export async function fetchConsents(supabase, profileId, version) {
  const { data, error } = await supabase.from("consent_records").select("kind")
    .eq("profile_id", profileId).eq("version", version);
  if (error) throwApiError(error);
  return data.map(record => record.kind);
}

export async function saveConsents(supabase, profileId, kinds, version) {
  const rows = kinds.map(kind => ({ profile_id: profileId, kind, version }));
  const { error } = await supabase.from("consent_records").insert(rows);
  if (error) throwApiError(error);
}

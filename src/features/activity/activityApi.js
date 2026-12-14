function unwrap({ data, error }) {
  if (error?.code === "42501") throw new Error("You don't have permission");
  if (error) throw error;
  return data;
}

function filteredQuery(supabase, organizationId, filters) {
  let query = supabase.from("audit_logs")
    .select("id, action, entity_type, entity_id, actor_id, metadata, created_at, profiles(full_name)")
    .eq("organization_id", organizationId);
  if (filters.entityType) query = query.eq("entity_type", filters.entityType);
  if (filters.actorId) query = query.eq("actor_id", filters.actorId);
  if (filters.from) query = query.gte("created_at", new Date(`${filters.from}T00:00:00`).toISOString());
  if (filters.to) {
    const exclusiveEnd = new Date(`${filters.to}T00:00:00`);
    exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);
    query = query.lt("created_at", exclusiveEnd.toISOString());
  }
  return query.order("created_at", { ascending: false });
}

export async function listActivityLogs(supabase, organizationId, filters, page) {
  const start = page * 50;
  return unwrap(await filteredQuery(supabase, organizationId, filters).range(start, start + 49));
}

export async function listActivityActors(supabase, organizationId) {
  const rows = unwrap(await supabase.from("organization_members")
    .select("profile_id, profiles!organization_members_profile_id_fkey(full_name, email)")
    .eq("organization_id", organizationId).order("joined_at"));
  return rows.map(row => ({ id: row.profile_id, name: row.profiles?.full_name || row.profiles?.email || row.profile_id }));
}

export async function exportActivityLogs(supabase, organizationId, filters) {
  const results = [];
  let start = 0;
  while (true) {
    const page = unwrap(await filteredQuery(supabase, organizationId, filters).range(start, start + 999));
    results.push(...page);
    if (page.length < 1000) return results;
    start += 1000;
  }
}

export async function resolveActivityTarget(supabase, row) {
  if (row.entity_type === "jobs") return `/jobs/${row.entity_id}`;
  if (row.entity_type === "assessments") return `/assessments/${row.entity_id}`;
  if (row.entity_type === "candidates") return `/candidates/${row.entity_id}`;
  if (row.entity_type === "applications") return `/reports/${row.entity_id}`;
  if (row.entity_type === "evaluations") {
    const { data, error } = await supabase.from("v_application_overview")
      .select("application_id").eq("evaluation_id", row.entity_id).maybeSingle();
    if (error) throw error;
    return data ? `/reports/${data.application_id}` : "/evaluations";
  }
  return null;
}

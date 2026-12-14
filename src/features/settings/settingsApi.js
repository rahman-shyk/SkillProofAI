function unwrap({ data, error }) {
  if (error?.code === "42501") throw new Error("You don't have permission");
  if (error) throw error;
  return data;
}

export async function loadSettings(supabase, userId, organizationId) {
  const [profile, organization] = await Promise.all([
    supabase.from("profiles").select("full_name, email, timezone").eq("id", userId).maybeSingle(),
    organizationId
      ? supabase.from("organizations").select("id, name, slug, website, industry, company_size, timezone, settings").eq("id", organizationId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  return { profile: unwrap(profile), organization: unwrap(organization) };
}

export async function saveProfileSettings(supabase, userId, values) {
  return unwrap(await supabase.from("profiles").update({
    full_name: values.full_name.trim(),
    timezone: values.timezone || null,
  }).eq("id", userId));
}

export async function saveOrganizationSettings(supabase, organizationId, values) {
  const current = unwrap(await supabase.from("organizations").select("settings").eq("id", organizationId).single());
  const settings = {
    ...(current.settings || {}),
    invite_expiry_days: Number(values.invite_expiry_days),
    default_assessment_duration: Number(values.default_assessment_duration),
    default_passing_percentage: Number(values.default_passing_percentage),
  };
  return unwrap(await supabase.from("organizations").update({
    name: values.name.trim(),
    website: values.website.trim() || null,
    industry: values.industry.trim() || null,
    company_size: values.company_size,
    timezone: values.timezone || null,
    settings,
  }).eq("id", organizationId));
}

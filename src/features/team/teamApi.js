const unwrap = ({ data, error }) => {
  if (error?.code === "42501") throw new Error("You don't have permission");
  if (error) throw error;
  return data;
};

function makeToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sendInvitation(supabase, invitationId, token) {
  const link = `${window.location.origin}/join/${token}`;
  try {
    const { error } = await supabase.functions.invoke("send-team-invitation", {
      body: { invitation_id: invitationId, token },
    });
    return { link, emailError: error };
  } catch (error) {
    return { link, emailError: error };
  }
}

export async function listTeamMembers(supabase, organizationId) {
  return unwrap(await supabase.from("organization_members")
    .select("role, joined_at, profile_id, profiles!organization_members_profile_id_fkey(full_name, email)")
    .eq("organization_id", organizationId).order("joined_at", { ascending: true }));
}

export async function listTeamInvitations(supabase, organizationId) {
  const rows = unwrap(await supabase.from("team_invitations")
    .select("id, email, role, status, created_at, expires_at")
    .eq("organization_id", organizationId).eq("status", "pending")
    .order("created_at", { ascending: false }));
  return rows;
}

export async function inviteTeamMember(supabase, { organizationId, email, role, invitedBy }) {
  const token = makeToken();
  const tokenHash = await hashToken(token);
  const { data, error } = await supabase.from("team_invitations").insert({
    organization_id: organizationId,
    email: email.trim().toLowerCase(),
    role,
    token_hash: tokenHash,
    invited_by: invitedBy,
  }).select("id").single();
  if (error?.code === "23505") throw new Error("This person already has a pending invitation.");
  if (error?.code === "42501") throw new Error("You don't have permission");
  if (error) throw error;
  return sendInvitation(supabase, data.id, token);
}

export async function updateMemberRole(supabase, organizationId, profileId, role) {
  return unwrap(await supabase.from("organization_members").update({ role })
    .eq("organization_id", organizationId).eq("profile_id", profileId));
}

export async function removeTeamMember(supabase, organizationId, profileId) {
  return unwrap(await supabase.from("organization_members").delete()
    .eq("organization_id", organizationId).eq("profile_id", profileId));
}

export async function revokeTeamInvitation(supabase, organizationId, invitationId) {
  return unwrap(await supabase.from("team_invitations").update({ status: "revoked" })
    .eq("organization_id", organizationId).eq("id", invitationId).eq("status", "pending"));
}

export async function resendTeamInvitation(supabase, organizationId, invitationId) {
  const token = makeToken();
  const tokenHash = await hashToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("team_invitations").update({
    token_hash: tokenHash,
    expires_at: expiresAt,
  }).eq("organization_id", organizationId).eq("id", invitationId);
  if (error?.code === "42501") throw new Error("You don't have permission");
  if (error) throw error;
  return sendInvitation(supabase, invitationId, token);
}

export async function acceptTeamInvitation(supabase, token) {
  const { data, error } = await supabase.rpc("accept_team_invitation", { p_token: token });
  if (error?.code === "P0001") throw new Error("This invitation is invalid or has expired.");
  if (error?.code === "42501") throw new Error("Sign in with the email address that received this invitation.");
  if (error) throw error;
  return data;
}

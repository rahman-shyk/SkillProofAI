import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const configuredAppUrl = Deno.env.get("APP_URL");
const corsHeaders = {
  "Access-Control-Allow-Origin": configuredAppUrl ? new URL(configuredAppUrl).origin : "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  const replacements: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, character => replacements[character]);
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM_EMAIL");
  if (!authorization || !supabaseUrl || !anonKey || !resendKey || !configuredAppUrl || !from) {
    return jsonResponse({ error: "Invitation email service is not configured." }, 500);
  }

  let invitationId: string;
  let token: string;
  try {
    const body = await request.json();
    invitationId = body.invitation_id;
    token = body.token;
    if (typeof invitationId !== "string" || typeof token !== "string" || !token) {
      return jsonResponse({ error: "Invitation details are required." }, 400);
    }
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400);
  }

  const supabase = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: invitation, error: inviteError } = await supabase.from("team_invitations")
    .select("id, email, organization_id, token_hash, status, expires_at")
    .eq("id", invitationId).maybeSingle();
  if (inviteError) return jsonResponse({ error: "Unable to verify this invitation." }, 403);
  if (!invitation || invitation.status !== "pending" || new Date(invitation.expires_at) <= new Date() ||
      await hashToken(token) !== invitation.token_hash) {
    return jsonResponse({ error: "This invitation is invalid or has expired." }, 403);
  }

  const { data: organization, error: organizationError } = await supabase.from("organizations")
    .select("name").eq("id", invitation.organization_id).maybeSingle();
  if (organizationError) return jsonResponse({ error: "Unable to verify the organization." }, 403);
  const orgName = escapeHtml(organization?.name || "the organization");
  const inviteUrl = `${configuredAppUrl.replace(/\/+$/, "")}/join/${encodeURIComponent(token)}`;
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [invitation.email],
      subject: `Join ${organization?.name || "your team"} on SkillProof AI`,
      html: `<p>You have been invited to join ${orgName} on SkillProof AI.</p><p><a href="${inviteUrl}">Accept invitation</a></p>`,
      text: `You have been invited to join ${organization?.name || "your team"} on SkillProof AI. Accept: ${inviteUrl}`,
    }),
  });
  if (!result.ok) {
    console.error("Team invitation email delivery failed", result.status);
    return jsonResponse({ error: "Invitation email could not be delivered. Copy and share the invitation link instead." }, 502);
  }
  return jsonResponse({ sent: true });
});

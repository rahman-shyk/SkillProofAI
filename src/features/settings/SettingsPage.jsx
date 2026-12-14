import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/authContext";
import { supabase } from "../../lib/supabase";
import { loadSettings, saveOrganizationSettings, saveProfileSettings } from "./settingsApi";

const tabs = ["Profile", "Organization", "Hiring defaults", "Privacy"];
const defaults = { invite_expiry_days: "7", default_assessment_duration: "60", default_passing_percentage: "70" };

export default function SettingsPage({ toast }) {
  const { org, profile, role, userId, refreshAccount } = useAuth();
  const canManageOrganization = role === "owner" || role === "admin";
  const [tab, setTab] = useState("Profile");
  const [profileValues, setProfileValues] = useState({ full_name: "", email: "", timezone: "" });
  const [organizationValues, setOrganizationValues] = useState({ name: "", slug: "", website: "", industry: "", company_size: "1-10", timezone: "", ...defaults });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!supabase || !userId) return null;
    return loadSettings(supabase, userId, org?.id);
  }, [org, userId]);

  useEffect(() => {
    let active = true;
    load().then(result => {
      if (!active || !result) return;
      const { profile: profileRow, organization } = result;
      setProfileValues({
        full_name: profileRow?.full_name || "",
        email: profileRow?.email || "",
        timezone: profileRow?.timezone || "",
      });
      if (organization) {
        setOrganizationValues(current => ({
          ...current,
          name: organization.name || "",
          slug: organization.slug || "",
          website: organization.website || "",
          industry: organization.industry || "",
          company_size: organization.company_size || "1-10",
          timezone: organization.timezone || "",
          invite_expiry_days: String(organization.settings?.invite_expiry_days ?? defaults.invite_expiry_days),
          default_assessment_duration: String(organization.settings?.default_assessment_duration ?? defaults.default_assessment_duration),
          default_passing_percentage: String(organization.settings?.default_passing_percentage ?? defaults.default_passing_percentage),
        }));
      }
      setError("");
    }).catch(issue => {
      if (active) setError(issue.message || "Unable to load settings.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [load]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (tab === "Profile") {
        await saveProfileSettings(supabase, userId, profileValues);
        await refreshAccount();
      } else {
        if (!org?.id || !canManageOrganization) throw new Error("You don't have permission");
        await saveOrganizationSettings(supabase, org.id, organizationValues);
        await refreshAccount();
      }
      toast(`${tab} settings saved.`);
    } catch (issue) {
      setError(issue.message || `Unable to save ${tab.toLowerCase()} settings.`);
    } finally {
      setSaving(false);
    }
  }

  const setProfile = key => event => setProfileValues(current => ({ ...current, [key]: event.target.value }));
  const setOrganization = key => event => setOrganizationValues(current => ({ ...current, [key]: event.target.value }));
  const showsOrganization = tab === "Organization" || tab === "Hiring defaults";

  return <>
    <section className="page-header"><div><p className="eyebrow">{org?.name || "ACCOUNT"}</p><h1>Settings</h1><p>Manage your profile, organization, and hiring defaults.</p></div></section>
    <div className="settings-layout">
      <nav className="settings-nav" aria-label="Settings sections">{tabs.map(name => <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>{name}</button>)}</nav>
      <article className={`panel settings-panel ${loading ? "is-loading" : ""}`}>
        <div className="panel-heading"><div><h2>{tab}</h2><p>{tab === "Profile" ? "Personal account details." : tab === "Privacy" ? "How SkillProof AI handles candidate and account data." : "Organization-wide configuration."}</p></div></div>
        {error && <div className="d-banner error" role="alert">{error}</div>}
        {loading ? <div className="d-empty">Loading settings…</div> : tab === "Privacy" ? (
          <div className="privacy-content">
            <h3>Data collected and used</h3>
            <ul><li>Account name, email address, and timezone.</li><li>Organization membership and workspace activity.</li><li>Candidate application and assessment submissions required for hiring workflows.</li><li>Assessment feedback and evaluation records, visible only to authorized organization members.</li></ul>
            <p>AI-generated evaluation is decision support only; a human makes every hiring decision.</p>
            {canManageOrganization && <p>To request deletion of candidate data, open the <a href="/candidates">Candidates</a> page and use “Delete candidate data”.</p>}
          </div>
        ) : <form onSubmit={save}>
          {tab === "Profile" && <div className="form-grid">
            <label>Full name<input required value={profileValues.full_name} onChange={setProfile("full_name")} autoComplete="name"/></label>
            <label>Email address<input disabled value={profileValues.email || profile?.email || ""}/></label>
            <label>Time zone<input value={profileValues.timezone} onChange={setProfile("timezone")} placeholder="e.g. America/Los_Angeles"/></label>
          </div>}
          {tab === "Organization" && (!canManageOrganization ? <div className="d-empty">Only an owner or admin can edit organization settings.</div> :
            <div className="form-grid">
              <label>Organization name<input required value={organizationValues.name} onChange={setOrganization("name")}/></label>
              <label>Slug <input readOnly value={organizationValues.slug}/></label>
              <label>Website<input type="url" value={organizationValues.website} onChange={setOrganization("website")} placeholder="https://example.com"/></label>
              <label>Industry<input value={organizationValues.industry} onChange={setOrganization("industry")}/></label>
              <label>Company size<select value={organizationValues.company_size} onChange={setOrganization("company_size")}>{["1-10", "11-50", "51-200", "201-1000", "1000+"].map(size => <option key={size}>{size}</option>)}</select></label>
              <label>Time zone<input value={organizationValues.timezone} onChange={setOrganization("timezone")} placeholder="e.g. America/Los_Angeles"/></label>
            </div>)}
          {tab === "Hiring defaults" && (!canManageOrganization ? <div className="d-empty">Only an owner or admin can edit organization settings.</div> :
            <div className="form-grid">
              <label>Invitation expiry<select value={organizationValues.invite_expiry_days} onChange={setOrganization("invite_expiry_days")}>{[3, 7, 14, 30].map(days => <option key={days} value={days}>{days} days</option>)}</select></label>
              <label>Default assessment duration<select value={organizationValues.default_assessment_duration} onChange={setOrganization("default_assessment_duration")}>{[30, 45, 60, 90].map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label>
              <label>Default passing percentage<input type="number" min="0" max="100" required value={organizationValues.default_passing_percentage} onChange={setOrganization("default_passing_percentage")}/></label>
            </div>)}
          {(!showsOrganization || canManageOrganization) && <button className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>}
        </form>}
      </article>
    </div>
  </>;
}

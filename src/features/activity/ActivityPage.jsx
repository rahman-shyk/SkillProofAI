import { useCallback, useEffect, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/authContext";
import { supabase } from "../../lib/supabase";
import { exportActivityLogs, listActivityActors, listActivityLogs, resolveActivityTarget } from "./activityApi";

const entityTypes = ["jobs", "assessments", "candidates", "applications", "invitations", "evaluations", "team_invitations"];
const nouns = { jobs: "a job", assessments: "an assessment", candidates: "a candidate", applications: "an application", invitations: "an invitation", evaluations: "an evaluation", team_invitations: "a team invitation" };
const verbs = { insert: "created", update: "updated", delete: "deleted" };
const actionSentence = action => {
  const [entity, verb] = (action || "").split(".");
  if (entity === "evaluations" && verb === "update") return "reviewed an evaluation";
  return `${verbs[verb] || "changed"} ${nouns[entity] || "workspace data"}`;
};
const csvValue = value => `"${String(value ?? "").replaceAll('"', '""')}"`;

function changedFields(metadata) {
  const changed = metadata?.changed;
  if (Array.isArray(changed)) return changed;
  if (changed && typeof changed === "object") return Object.keys(changed);
  return [];
}

export default function ActivityPage() {
  const { org } = useAuth();
  const [filters, setFilters] = useState({ entityType: "", actorId: "", from: "", to: "" });
  const [actors, setActors] = useState([]);
  const [rows, setRows] = useState([]);
  const [targets, setTargets] = useState({});
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const organizationId = org?.id;

  const load = useCallback(async () => {
    if (!supabase || !org?.id) return { activityRows: [], actorRows: [], targetEntries: [] };
    const [activityRows, actorRows] = await Promise.all([
      listActivityLogs(supabase, org.id, filters, page),
      listActivityActors(supabase, org.id),
    ]);
    const targetEntries = await Promise.all(activityRows.map(async row => [row.id, await resolveActivityTarget(supabase, row)]));
    return { activityRows, actorRows, targetEntries };
  }, [org, filters, page]);

  useEffect(() => {
    let active = true;
    load().then(({ activityRows, actorRows, targetEntries }) => {
      if (!active) return;
      setRows(activityRows);
      setTargets(Object.fromEntries(targetEntries));
      setActors(actorRows);
      setHasNext(activityRows.length === 50);
      setError("");
    }).catch(issue => {
      if (active) setError(issue.message || "Unable to load activity.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [load]);

  function changeFilter(key, value) {
    setLoading(true);
    setError("");
    setPage(0);
    setFilters(current => ({ ...current, [key]: value }));
  }

  function changePage(nextPage) {
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  async function downloadCsv() {
    setExporting(true);
    setError("");
    try {
      const allRows = await exportActivityLogs(supabase, organizationId, filters);
      const lines = [
        ["Timestamp", "Actor", "Action", "Entity", "Entity ID", "Changed fields"].map(csvValue).join(","),
        ...allRows.map(row => [
          row.created_at,
          row.profiles?.full_name || "System",
          actionSentence(row.action),
          row.entity_type,
          row.entity_id,
          changedFields(row.metadata).join("; "),
        ].map(csvValue).join(",")),
      ];
      const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "activity-log.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (issue) {
      setError(issue.message || "Unable to export activity.");
    } finally {
      setExporting(false);
    }
  }

  return <>
    <section className="page-header">
      <div><p className="eyebrow">{org?.name || "WORKSPACE"}</p><h1>Activity log</h1><p>Review important actions in your organization.</p></div>
      <button className="secondary-button" disabled={exporting || loading} onClick={downloadCsv}><Download size={15}/>{exporting ? "Exporting…" : "Export CSV"}</button>
    </section>
    <section className="activity-filters panel" aria-label="Activity filters">
      <label>Entity type<select value={filters.entityType} onChange={event => changeFilter("entityType", event.target.value)}><option value="">All entities</option>{entityTypes.map(type => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
      <label>Actor<select value={filters.actorId} onChange={event => changeFilter("actorId", event.target.value)}><option value="">All actors</option>{actors.map(actor => <option key={actor.id} value={actor.id}>{actor.name}</option>)}</select></label>
      <label>From<input type="date" value={filters.from} onChange={event => changeFilter("from", event.target.value)}/></label>
      <label>To<input type="date" value={filters.to} onChange={event => changeFilter("to", event.target.value)}/></label>
    </section>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    <article className={`panel activity-log-panel ${loading ? "is-loading" : ""}`}>
      {loading ? <div className="d-empty">Loading activity…</div> : rows.length === 0 ? <div className="d-empty">No activity matches these filters.</div> : (
        <div className="table-wrap"><table><thead><tr><th>Actor</th><th>Action</th><th>Details</th><th>When</th><th>Record</th></tr></thead><tbody>
          {rows.map(row => {
            const changes = changedFields(row.metadata);
            const path = targets[row.id];
            return <tr key={row.id}>
              <td>{row.profiles?.full_name || "System"}</td>
              <td>{actionSentence(row.action)}</td>
              <td>{changes.length ? <div className="activity-chips">{changes.map(field => <span className="chip" key={field}>{field}</span>)}</div> : "—"}</td>
              <td>{new Date(row.created_at).toLocaleString()}</td>
              <td>{path ? <Link className="activity-record-link" to={path}><ExternalLink size={14}/>Open</Link> : "—"}</td>
            </tr>;
          })}
        </tbody></table></div>
      )}
      {!loading && rows.length > 0 &&       <div className="pagination"><span>Page {page + 1} · 50 per page</span><div><button disabled={page === 0} onClick={() => changePage(page - 1)}>Previous</button><button disabled={!hasNext} onClick={() => changePage(page + 1)}>Next</button></div></div>}
    </article>
  </>;
}

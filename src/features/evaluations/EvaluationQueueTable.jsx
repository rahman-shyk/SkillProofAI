import { Link } from "react-router-dom";
import { FileText, RotateCw } from "lucide-react";
import RowMenu from "../../components/ui/RowMenu";

const STAGE_LABELS = {
  applied: "Applied",
  invited: "Invited",
  in_progress: "In progress",
  submitted: "Submitted",
  evaluated: "Evaluated",
  shortlisted: "Shortlisted",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

function shortDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function scoreLabel(value) {
  return value == null ? "—" : `${Math.round(Number(value))}%`;
}

function statusStyle(row) {
  if (row.review_status === "approved") return "completed";
  if (row.review_status === "overridden") return "evaluated";
  if (row.review_status === "evaluation_failed") return "rejected";
  return "pending";
}

export default function EvaluationQueueTable({
  rows, failed, busyId, onRetry, onOpenReport, selectable = false, selectedIds = [], onToggleSelection,
  selectionJobId = "",
}) {
  return <div className="ui-card">
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead><tr>
          {selectable && <th><span className="eval-sr-label">Compare</span></th>}
          <th>Candidate</th><th>Job</th><th>Score</th><th>Band</th><th>Confidence</th><th>Submitted</th><th className="ui-end">Actions</th>
        </tr></thead>
        <tbody>
          {rows.map(row => {
            const score = row.score == null ? null : Number(row.score);
            const confidence = row.confidence == null ? null : Math.round(Number(row.confidence) * 100);
            const reportPath = row.application_id ? `/reports/${row.application_id}` : null;
            const selected = selectedIds.includes(row.application_id);
            const disabled = !selected && (
              selectedIds.length >= 4
              || (selectionJobId && row.job_id !== selectionJobId)
            );
            const menuItems = failed
              ? [{ label: busyId === row.submission_id ? "Retrying…" : "Retry evaluation", icon: RotateCw, disabled: busyId === row.submission_id, onClick: () => onRetry(row) }]
              : [{ label: "Open report", icon: FileText, onClick: () => onOpenReport(row.application_id) }];
            return <tr key={failed ? row.submission_id : row.application_id}>
              {selectable && <td><input
                type="checkbox"
                aria-label={`Select ${row.full_name || "Deleted candidate"} for comparison`}
                checked={selected}
                disabled={disabled}
                onChange={() => onToggleSelection(row)}
              /></td>}
              <td>
                {reportPath ? <Link className="ui-cell-link" to={reportPath}>
                  <span className="ui-cell"><strong>{row.full_name}</strong><small>{row.email}</small></span>
                </Link> : <span className="ui-cell"><strong>{row.full_name}</strong><small>{row.email}</small></span>}
              </td>
              <td><span className="ui-cell"><strong>{row.job_title}</strong>
                {failed && <small>{row.assessment_title}</small>}
              </span></td>
              <td>
                {failed ? <span className="ui-muted">Not scored</span> : <div className="eval-score-cell">
                  <span className="eval-score-track"><i style={{ width: `${Math.min(100, Math.max(0, score ?? 0))}%` }} /></span>
                  <strong>{scoreLabel(score)}</strong>
                </div>}
              </td>
              <td>{failed ? <span className="status status-rejected">Failed</span>
                : <span className={`ui-chip eval-band eval-band--${row.advisory_band || "mixed"}`}>{row.advisory_band || "—"}</span>}</td>
              <td>{failed ? <span className="ui-muted">—</span> : confidence == null
                ? <span className="ui-muted">—</span>
                : <div className="eval-confidence"><span><i style={{ width: `${Math.min(100, Math.max(0, confidence))}%` }} /></span><small>{confidence}%</small></div>}</td>
              <td><span className="ui-cell"><strong>{shortDate(row.submitted_at)}</strong>
                <small className={`status status-${statusStyle(row)}`}>{failed ? "Needs retry" : STAGE_LABELS[row.stage] || row.stage}</small>
              </span></td>
              <td className="ui-end"><RowMenu
                label={`${failed ? "Retry" : "Open"} actions for ${row.full_name}`}
                items={menuItems}
              /></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </div>;
}

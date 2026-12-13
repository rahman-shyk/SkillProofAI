import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { GitCompareArrows, Printer, Save, UsersRound } from "lucide-react";
import EmptyState from "../../components/ui/EmptyState";
import Notice from "../../components/ui/Notice";
import PageHeader from "../../components/ui/PageHeader";
import RowMenu from "../../components/ui/RowMenu";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import ComparisonTable from "./ComparisonTable";
import {
  deleteComparison,
  getComparison,
  listComparableCandidates,
  listComparisonJobs,
  listComparisons,
  loadComparison,
  saveComparison,
  shortlistMany,
} from "./comparisonApi";

const REVIEWER_ROLES = ["owner", "admin", "recruiter", "hiring_manager", "technical_reviewer"];
const COMPARISON_WRITER_ROLES = ["owner", "admin", "recruiter"];

function Dialog({ title, onClose, children }) {
  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return <div className="comparison-dialog-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="comparison-dialog" role="dialog" aria-modal="true" aria-labelledby="comparison-dialog-title">
      <h2 id="comparison-dialog-title">{title}</h2>
      {children}
    </section>
  </div>;
}

function defaultName(jobTitle) {
  return `${jobTitle} – ${new Date().toLocaleDateString()}`;
}

function candidateDisplayName(candidate) {
  return candidate?.full_name || "Deleted candidate";
}

export default function ComparisonPage({ toast }) {
  const { org, role, session } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const jobId = searchParams.get("job") ?? "";
  const appsParam = searchParams.get("apps") ?? "";
  const selectedIds = useMemo(() =>
    [...new Set(appsParam.split(",").filter(Boolean))].slice(0, 4),
  [appsParam]);
  const selectionKey = selectedIds.join(",");
  const canReview = REVIEWER_ROLES.includes(role);
  const canManageComparisons = COMPARISON_WRITER_ROLES.includes(role);

  const [jobs, setJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [candidates, setCandidates] = useState([]);
  const [candidatesLoading, setCandidatesLoading] = useState(Boolean(jobId));
  const [comparisonCandidates, setComparisonCandidates] = useState([]);
  const [comparisonLoading, setComparisonLoading] = useState(Boolean(selectedIds.length && jobId));
  const [savedComparisons, setSavedComparisons] = useState([]);
  const [savedLoading, setSavedLoading] = useState(true);
  const [error, setError] = useState("");
  const [comparisonError, setComparisonError] = useState("");
  const [actionError, setActionError] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [shortlistIds, setShortlistIds] = useState([]);
  const [shortlistOpen, setShortlistOpen] = useState(false);
  const [shortlistNote, setShortlistNote] = useState("");
  const [shortlistResult, setShortlistResult] = useState(null);
  const [shortlisting, setShortlisting] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  useEffect(() => {
    if (!org?.id || !supabase) return undefined;
    let stale = false;
    Promise.all([
      listComparisonJobs(supabase, org.id),
      listComparisons(supabase, org.id),
    ]).then(([nextJobs, comparisons]) => {
      if (stale) return;
      setJobs(nextJobs);
      setSavedComparisons(comparisons);
      setError("");
    }).catch(reason => {
      if (!stale) setError(reason.message || "Could not load comparison data.");
    }).finally(() => {
      if (!stale) {
        setJobsLoading(false);
        setSavedLoading(false);
      }
    });
    return () => { stale = true; };
  }, [org?.id]);

  useEffect(() => {
    if (!org?.id || !supabase || !jobId) return undefined;
    let stale = false;
    listComparableCandidates(supabase, org.id, jobId)
      .then(rows => { if (!stale) setCandidates(rows); })
      .catch(reason => { if (!stale) setError(reason.message || "Could not load evaluated candidates."); })
      .finally(() => { if (!stale) setCandidatesLoading(false); });
    return () => { stale = true; };
  }, [org?.id, jobId]);

  useEffect(() => {
    if (!org?.id || !supabase || !selectedIds.length || !jobId) return undefined;
    let stale = false;
    loadComparison(supabase, org.id, selectedIds, jobId)
      .then(rows => {
        if (!stale) {
          setComparisonCandidates(rows);
          setComparisonError("");
        }
      })
      .catch(reason => { if (!stale) setComparisonError(reason.message || "Could not compare these candidates."); })
      .finally(() => { if (!stale) setComparisonLoading(false); });
    return () => { stale = true; };
  }, [org?.id, jobId, selectedIds, selectionKey]);

  const selectedJob = jobs.find(job => job.id === jobId);
  const selectedSet = new Set(selectedIds);
  const comparisonIsLoading = comparisonLoading && Boolean(jobId) && selectedIds.length > 0;
  const validComparisonSelection = comparisonCandidates.length >= 2
    && comparisonCandidates.every(candidate => !candidate.unavailable && candidate.evaluation);

  const updateApplicationIds = useCallback(nextIds => {
    const params = new URLSearchParams(searchParams);
    if (jobId) params.set("job", jobId);
    const next = [...new Set(nextIds)].slice(0, 4);
    if (next.length) params.set("apps", next.join(","));
    else params.delete("apps");
    setComparisonLoading(next.length > 0);
    setComparisonCandidates([]);
    setComparisonError("");
    setShortlistIds([]);
    setSearchParams(params, { replace: true });
  }, [jobId, searchParams, setSearchParams]);

  function changeJob(nextJobId) {
    setCandidates([]);
    setComparisonCandidates([]);
    setComparisonLoading(false);
    setCandidatesLoading(Boolean(nextJobId));
    setComparisonError("");
    setActionError("");
    setSearchParams(nextJobId ? { job: nextJobId } : {}, { replace: true });
  }

  function toggleCandidate(applicationId) {
    if (selectedSet.has(applicationId)) {
      updateApplicationIds(selectedIds.filter(id => id !== applicationId));
      return;
    }
    if (selectedIds.length >= 4) return;
    updateApplicationIds([...selectedIds, applicationId]);
  }

  function toggleShortlist(applicationId) {
    setShortlistIds(current => current.includes(applicationId)
      ? current.filter(id => id !== applicationId)
      : [...current, applicationId]);
    setShortlistResult(null);
  }

  async function openSavedComparison(comparisonId) {
    setActionError("");
    try {
      const comparison = await getComparison(supabase, org.id, comparisonId);
      if (!comparison) throw new Error("This saved comparison is no longer available.");
      setComparisonLoading(true);
      setComparisonCandidates([]);
      setShortlistIds([]);
      setSearchParams({
        job: comparison.job_id,
        apps: comparison.application_ids.join(","),
      });
    } catch (reason) {
      setActionError(reason.message || "Could not open this comparison.");
    }
  }

  function openSaveDialog() {
    setSaveName(defaultName(selectedJob?.title ?? "Candidate comparison"));
    setSaveError("");
    setSaveOpen(true);
  }

  async function saveCurrentComparison(event) {
    event.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      await saveComparison(supabase, {
        orgId: org.id,
        jobId,
        name: saveName,
        applicationIds: selectedIds,
        createdBy: session?.user?.id,
      });
      setSaveOpen(false);
      toast("Comparison saved");
      try {
        setSavedComparisons(await listComparisons(supabase, org.id));
      } catch (reason) {
        setActionError(`Comparison saved, but the list could not be refreshed: ${reason.message || "Please reload the page."}`);
      }
    } catch (reason) {
      setSaveError(reason.message || "Could not save this comparison.");
    } finally {
      setSaving(false);
    }
  }

  async function removeComparison(comparison) {
    if (!canManageComparisons || !window.confirm(`Delete "${comparison.name}"?`)) return;
    setDeletingId(comparison.id);
    setActionError("");
    try {
      await deleteComparison(supabase, comparison.id);
      setSavedComparisons(current => current.filter(item => item.id !== comparison.id));
      toast("Comparison deleted");
    } catch (reason) {
      setActionError(reason.message || "Could not delete this comparison.");
    } finally {
      setDeletingId("");
    }
  }

  async function confirmShortlist(event) {
    event.preventDefault();
    setShortlisting(true);
    setShortlistResult(null);
    try {
      const results = await shortlistMany(supabase, shortlistIds, shortlistNote);
      setShortlistResult(results);
      setComparisonCandidates(current => current.map(candidate =>
        results.some(result => result.application_id === candidate.application_id && result.success)
          ? { ...candidate, stage: "shortlisted" }
          : candidate,
      ));
      setActionError("");
      const succeeded = results.filter(result => result.success).length;
      toast(`${succeeded} of ${results.length} candidate${results.length === 1 ? "" : "s"} shortlisted`);
    } catch (reason) {
      setActionError(reason.message || "Could not shortlist candidates.");
    } finally {
      setShortlisting(false);
    }
  }

  const sameAssessment = comparisonCandidates.length > 0
    && comparisonCandidates.every(candidate =>
      candidate.assessment_id
      && candidate.assessment_id === comparisonCandidates[0].assessment_id,
    );
  const shortlistedNames = shortlistIds.map(id =>
    candidateDisplayName(comparisonCandidates.find(candidate => candidate.application_id === id)),
  );
  const resultCandidateById = new Map(comparisonCandidates.map(candidate => [candidate.application_id, candidate]));

  if (!org?.id || !supabase) return <main className="ui-page comparison-page">
    <div className="d-banner error" role="alert">An organization workspace is required to compare candidates.</div>
  </main>;

  const headerActions = <>
    {canManageComparisons && <button className="secondary-button" type="button" onClick={openSaveDialog} disabled={!validComparisonSelection || comparisonIsLoading}>
      <Save size={16}/>Save comparison
    </button>}
    {canReview && <button className="primary-button" type="button" onClick={() => {
      setShortlistNote("");
      setShortlistResult(null);
      setShortlistOpen(true);
    }} disabled={shortlistIds.length === 0 || !comparisonCandidates.length}>
      Shortlist selected{shortlistIds.length ? ` (${shortlistIds.length})` : ""}
    </button>}
    <button className="secondary-button" type="button" onClick={() => window.print()} disabled={comparisonCandidates.length < 2}>
      <Printer size={16}/>Print
    </button>
  </>;

  return <main className="ui-page comparison-page">
    <PageHeader
      eyebrow="Evaluation"
      title="Candidate Comparison"
      description="Compare evaluated candidates for the same role."
      actions={headerActions}
    />
    <Notice icon={GitCompareArrows}>AI-assisted scores are decision support. Review each report before deciding.</Notice>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {actionError && <div className="d-banner error" role="alert">{actionError}</div>}

    <section className="d-card comparison-picker">
      <div className="eval-section-heading">
        <div><h2>Choose candidates</h2><p>Select one job and 2–4 candidates with current evaluations.</p></div>
        <span className="ui-badge">{selectedIds.length} / 4 selected</span>
      </div>
      <label className="ui-filter-select comparison-job-select" htmlFor="comparison-job">Job
        <select id="comparison-job" value={jobId} onChange={event => changeJob(event.target.value)} disabled={jobsLoading}>
          <option value="">Select a job</option>
          {jobs.map(job => <option key={job.id} value={job.id}>{job.title}</option>)}
        </select>
      </label>
      {!jobId && !jobsLoading && <div className="comparison-inline-empty">
        {jobs.length
          ? <EmptyState icon={UsersRound} title="Choose a job" description="Jobs with evaluated candidates are available in the list above."/>
          : <><EmptyState icon={UsersRound} title="No evaluated candidates yet" description="Once candidates complete assessments and receive evaluations, you can compare them here."/>
            <Link className="secondary-button" to="/invitations">Go to invitations</Link></>}
      </div>}
      {jobId && candidatesLoading && <div className="d-card eval-loading" role="status">Loading evaluated candidates…</div>}
      {jobId && !candidatesLoading && candidates.length < 2 && <div className="comparison-inline-empty">
        <EmptyState icon={UsersRound} title="Not enough evaluated candidates"
          description="At least two candidates need a current evaluation before you can compare them."/>
        <Link className="secondary-button" to="/invitations">Go to invitations</Link>
      </div>}
      {jobId && !candidatesLoading && candidates.length >= 2 && <div className="ui-card comparison-candidate-list">
        <div className="ui-table-wrap"><table className="ui-table">
          <thead><tr><th>Select</th><th>Candidate</th><th>Score</th><th>Band</th><th>Stage</th></tr></thead>
          <tbody>{candidates.map(candidate => {
            const checked = selectedSet.has(candidate.application_id);
            const disabled = !checked && selectedIds.length >= 4;
            return <tr key={candidate.application_id}>
              <td><input
                type="checkbox"
                aria-label={`Select ${candidate.full_name || "Deleted candidate"} for comparison`}
                checked={checked}
                disabled={disabled}
                onChange={() => toggleCandidate(candidate.application_id)}
              /></td>
              <td><span className="ui-cell"><strong>{candidate.full_name || "Deleted candidate"}</strong><small>{candidate.email}</small></span></td>
              <td><strong>{candidate.score == null ? "n/a" : `${Number(candidate.score).toFixed(1)}%`}</strong></td>
              <td>{candidate.advisory_band
                ? <span className={`ui-chip eval-band eval-band--${candidate.advisory_band}`}>{candidate.advisory_band}</span>
                : <span className="comparison-muted">n/a</span>}</td>
              <td><span className={`status status-${candidate.stage === "shortlisted" ? "shortlisted" : candidate.stage === "rejected" ? "rejected" : "pending"}`}>
                {(candidate.stage || "—").replaceAll("_", " ")}</span></td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>}
      {selectedIds.length > 0 && selectedIds.length < 2 && <p className="comparison-selection-hint">Select at least one more candidate to compare.</p>}
      {selectedIds.length > 4 && <p className="d-banner error" role="alert">A comparison can include at most four candidates.</p>}
    </section>

    {comparisonError && <div className="d-banner error" role="alert">{comparisonError}</div>}
    {comparisonIsLoading && <div className="d-card eval-loading" role="status">Loading comparison…</div>}
    {!comparisonIsLoading && selectedIds.length >= 2 && comparisonCandidates.length >= 2 && !comparisonError && <>
      <ComparisonTable
        candidates={comparisonCandidates}
        sameAssessment={sameAssessment}
        canReview={canReview}
        shortlistIds={shortlistIds}
        onToggleShortlist={toggleShortlist}
      />
      {comparisonCandidates.some(candidate => candidate.unavailable) && <p className="comparison-selection-hint">One or more selected candidate evaluations are no longer available.</p>}
    </>}
    {!comparisonIsLoading && selectedIds.length > 0 && selectedIds.length < 2 && comparisonCandidates.length > 0 && <div className="comparison-single-selection">
      <span>{candidateDisplayName(comparisonCandidates[0])} selected.</span>
      <p>Add at least one more evaluated candidate to build the comparison matrix.</p>
    </div>}

    <details className="d-card comparison-saved" open>
      <summary>Saved comparisons <span className="ui-badge">{savedComparisons.length}</span></summary>
      {!canManageComparisons && <p className="comparison-selection-hint">Only workspace managers can save or delete comparisons.</p>}
      {savedLoading ? <div className="eval-loading" role="status">Loading saved comparisons…</div>
        : savedComparisons.length ? <div className="ui-card comparison-saved-table">
          <div className="ui-table-wrap"><table className="ui-table">
            <thead><tr><th>Name</th><th>Job</th><th>Candidates</th><th>Created by</th><th>Date</th><th className="ui-end">Actions</th></tr></thead>
            <tbody>{savedComparisons.map(comparison => <tr key={comparison.id}>
              <td><strong>{comparison.name}</strong></td>
              <td>{comparison.job_title}</td>
              <td>{comparison.candidate_count}</td>
              <td>{comparison.creator_name}</td>
              <td>{new Date(comparison.created_at).toLocaleDateString()}</td>
              <td className="ui-end"><RowMenu label={`Actions for ${comparison.name}`} items={[
                { label: "Open comparison", icon: GitCompareArrows, onClick: () => openSavedComparison(comparison.id) },
                { label: deletingId === comparison.id ? "Deleting…" : "Delete comparison", disabled: !canManageComparisons || deletingId === comparison.id, onClick: () => removeComparison(comparison) },
              ]}/></td>
            </tr>)}</tbody>
          </table></div>
        </div> : <EmptyState icon={Save} title="No saved comparisons" description="Save a comparison to reopen it later."/>}
    </details>

    {saveOpen && <Dialog title="Save comparison" onClose={() => setSaveOpen(false)}>
      <form className="comparison-dialog-form" onSubmit={saveCurrentComparison}>
        <label htmlFor="comparison-name">Comparison name</label>
        <input id="comparison-name" value={saveName} onChange={event => setSaveName(event.target.value)} maxLength={120} required/>
        {saveError && <div className="d-banner error" role="alert">{saveError}</div>}
        <div className="comparison-dialog-actions">
          <button type="button" className="secondary-button" onClick={() => setSaveOpen(false)}>Cancel</button>
          <button type="submit" className="primary-button" disabled={saving || !saveName.trim()}>{saving ? "Saving…" : "Save comparison"}</button>
        </div>
      </form>
    </Dialog>}

    {shortlistOpen && <Dialog title="Shortlist selected candidates" onClose={() => setShortlistOpen(false)}>
      <form className="comparison-dialog-form" onSubmit={confirmShortlist}>
        {shortlistResult ? <>
          <p>Shortlisting results:</p>
          <ul className="comparison-action-results">{shortlistResult.map(result => <li key={result.application_id}>
            <strong>{candidateDisplayName(resultCandidateById.get(result.application_id))}</strong>
            {result.success ? <span>Shortlisted</span> : <span className="comparison-result-error">{result.error}</span>}
          </li>)}</ul>
        </> : <>
          <p>Move these candidates to the shortlisted stage?</p>
          <ul className="comparison-confirm-list">{shortlistedNames.map(name => <li key={name}>{name}</li>)}</ul>
          <label htmlFor="comparison-shortlist-note">Optional note</label>
          <textarea id="comparison-shortlist-note" value={shortlistNote} onChange={event => setShortlistNote(event.target.value)} rows={3} maxLength={2000}/>
        </>}
        {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
        <div className="comparison-dialog-actions">
          {shortlistResult
            ? <button type="button" className="primary-button" onClick={() => setShortlistOpen(false)}>Done</button>
            : <>
              <button type="button" className="secondary-button" onClick={() => setShortlistOpen(false)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={shortlisting}>{shortlisting ? "Shortlisting…" : "Confirm shortlist"}</button>
            </>}
        </div>
      </form>
    </Dialog>}
  </main>;
}

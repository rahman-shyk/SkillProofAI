import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Search, X } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { searchCandidates } from "../candidates/candidatesApi";
import {
  getInviteExpiryDefault, inviteCandidates, listOpenJobs, listPublishedAssessmentsForJob,
} from "./invitationsApi";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_MESSAGE = "Hello,\n\nWe’d like to invite you to complete a practical skills assessment for this role. Please use the link below to get started.\n\nBest,\nThe hiring team";

function selectionKey(selection) {
  return selection.candidateId || `new:${selection.email.toLowerCase()}`;
}

function friendlyName(email) {
  return email.split("@")[0].replace(/[._+-]+/g, " ").replace(/\b\w/g, character => character.toUpperCase());
}

export default function InviteWizard({
  orgId, initialJobId = "", initialCandidate = null, close, onComplete, toast,
}) {
  const [step, setStep] = useState(1);
  const [jobs, setJobs] = useState([]);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [jobId, setJobId] = useState(initialJobId);
  const [assessments, setAssessments] = useState([]);
  const [assessmentRequestJobId, setAssessmentRequestJobId] = useState("");
  const [assessmentId, setAssessmentId] = useState("");
  const [selectedCandidates, setSelectedCandidates] = useState(() => initialCandidate ? [initialCandidate] : []);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [candidateRows, setCandidateRows] = useState([]);
  const [candidateRequestKey, setCandidateRequestKey] = useState("");
  const [candidateLoadError, setCandidateLoadError] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [emailPaste, setEmailPaste] = useState("");
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [expiresInDays, setExpiresInDays] = useState(14);
  const [expiryLoaded, setExpiryLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);

  useEffect(() => {
    let active = true;
    listOpenJobs(supabase, orgId)
      .then(jobRows => {
        if (!active) return;
        setJobs(jobRows);
        setJobsLoaded(true);
        setJobId(current => {
          if (initialJobId && jobRows.some(job => job.id === initialJobId)) return initialJobId;
          return jobRows.some(job => job.id === current) ? current : "";
        });
      }).catch(reason => {
        if (active) {
          setJobsLoaded(true);
          setError(reason.message || "Could not load open jobs.");
        }
      });
    getInviteExpiryDefault(supabase, orgId)
      .then(defaultDays => {
        if (!active) return;
        setExpiresInDays(defaultDays);
        setExpiryLoaded(true);
      }).catch(reason => {
        if (!active) return;
        setExpiresInDays(14);
        setExpiryLoaded(true);
        setError(reason.message || "Could not load organization invitation settings; using 14 days.");
      });
    return () => { active = false; };
  }, [orgId, initialJobId]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(candidateSearch), 250);
    return () => window.clearTimeout(timer);
  }, [candidateSearch]);

  useEffect(() => {
    if (step !== 2) return undefined;
    let active = true;
    searchCandidates(supabase, orgId, debouncedSearch)
      .then(rows => {
        if (active) {
          setCandidateRows(rows);
          setCandidateRequestKey(`${orgId}:${debouncedSearch}`);
          setCandidateLoadError("");
        }
      })
      .catch(reason => {
        if (active) {
          setCandidateRows([]);
          setCandidateRequestKey(`${orgId}:${debouncedSearch}`);
          setCandidateLoadError(reason.message || "Could not search candidates.");
        }
      });
    return () => { active = false; };
  }, [orgId, debouncedSearch, step]);

  useEffect(() => {
    if (!jobId) return undefined;
    let active = true;
    listPublishedAssessmentsForJob(supabase, orgId, jobId)
      .then(rows => {
        if (!active) return;
        setAssessments(rows);
        setAssessmentRequestJobId(jobId);
        setAssessmentId(current => rows.some(item => item.id === current) ? current : "");
      }).catch(reason => {
        if (active) {
          setAssessmentRequestJobId(jobId);
          setError(reason.message || "Could not load published assessments.");
        }
      });
    return () => { active = false; };
  }, [orgId, jobId]);

  useEffect(() => {
    const handleKeyDown = event => { if (event.key === "Escape" && !busy) close(); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, close]);

  const selectedKeys = useMemo(() => new Set(selectedCandidates.map(selectionKey)), [selectedCandidates]);
  const selectedJob = jobs.find(job => job.id === jobId);
  const selectedAssessment = assessments.find(assessment => assessment.id === assessmentId);
  const canContinue = step === 1 ? Boolean(jobId && assessmentId) : selectedCandidates.length > 0;
  const candidateResultsReady = candidateRequestKey === `${orgId}:${debouncedSearch}`;
  const assessmentsLoading = Boolean(jobId) && assessmentRequestJobId !== jobId;

  function toggleCandidate(candidate) {
    const selection = {
      candidateId: candidate.id,
      name: candidate.full_name,
      email: candidate.email,
    };
    const key = selectionKey(selection);
    setSelectedCandidates(current => current.some(item => selectionKey(item) === key)
      ? current.filter(item => selectionKey(item) !== key)
      : [...current, selection]);
  }

  function addNewCandidate(event) {
    event.preventDefault();
    const name = newName.trim();
    const email = newEmail.trim().toLowerCase();
    if (!name) { setError("Enter the candidate's name."); return; }
    if (!EMAIL_PATTERN.test(email)) { setError("Enter a valid candidate email."); return; }
    if (selectedCandidates.some(item => item.email.toLowerCase() === email)) {
      setError("This email is already in the invitation list.");
      return;
    }
    setSelectedCandidates(current => [...current, { new: { name, email }, name, email }]);
    setNewName("");
    setNewEmail("");
    setError("");
  }

  function addEmailList() {
    const emails = emailPaste.split(/[\s,;]+/).map(email => email.trim().toLowerCase()).filter(Boolean);
    const invalid = emails.filter(email => !EMAIL_PATTERN.test(email));
    if (invalid.length) { setError(`These email addresses are invalid: ${invalid.slice(0, 3).join(", ")}`); return; }
    const seen = new Set(selectedCandidates.map(item => item.email.toLowerCase()));
    const additions = [];
    for (const email of emails) {
      if (seen.has(email)) continue;
      seen.add(email);
      const name = friendlyName(email);
      additions.push({ new: { name, email }, name, email });
    }
    if (!additions.length) { setError("No new email addresses to add."); return; }
    setSelectedCandidates(current => [...current, ...additions]);
    setEmailPaste("");
    setError("");
  }

  function continueWizard() {
    if (!canContinue) return;
    setError("");
    setStep(value => value + 1);
  }

  async function submitInvitations() {
    if (!selectedJob || !selectedAssessment || !selectedCandidates.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const sent = await inviteCandidates(supabase, {
        orgId,
        jobId,
        assessmentId,
        candidates: selectedCandidates.map(selection => selection.candidateId
          ? { candidateId: selection.candidateId }
          : { new: selection.new }),
        message,
        expiresInDays,
      });
      setResults(sent);
      setStep(4);
      onComplete?.(sent);
      const emailed = sent.filter(result => result.emailSent).length;
      if (emailed > 0) toast(`${emailed} invitation email${emailed === 1 ? "" : "s"} sent`);
    } catch (reason) {
      setError(reason.message || "Could not send invitations.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(link) {
    try {
      await navigator.clipboard.writeText(link);
      toast("Invitation link copied");
    } catch {
      setError("Could not copy the link. Copy it from the result below.");
    }
  }

  const progressLabels = ["Choose assessment", "Choose candidates", "Review & send"];

  return <div className="modal-backdrop invite-wizard-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !busy) close();
  }}>
    <section className="invite-wizard" role="dialog" aria-modal="true" aria-labelledby="invite-wizard-title">
      <header className="invite-wizard-header"><div><small>ASSESSMENT INVITATION</small>
        <h2 id="invite-wizard-title">{step === 4 ? "Invitation results" : "Invite candidates"}</h2></div>
        <button type="button" className="icon-button" aria-label="Close invite wizard" disabled={busy} onClick={close}><X size={20}/></button>
      </header>
      {step < 4 && <nav className="invite-wizard-steps" aria-label="Invitation steps">
        {progressLabels.map((label, index) => <div className={step === index + 1 ? "active" : step > index + 1 ? "complete" : ""} key={label}>
          <span>{step > index + 1 ? <Check size={14}/> : index + 1}</span><small>{label}</small>
        </div>)}
      </nav>}
      <div className="invite-wizard-body">
        {step === 1 && <section className="invite-wizard-section">
          <h3>Choose an open job and its published assessment</h3>
          <label>Job<select required value={jobId} onChange={event => {
            setAssessments([]);
            setAssessmentId("");
            setJobId(event.target.value);
          }}>
            <option value="">Select an open job…</option>{jobs.map(job => <option value={job.id} key={job.id}>{job.title}</option>)}
          </select></label>
          {jobId && <label>Published assessment<select required value={assessmentId} onChange={event => setAssessmentId(event.target.value)}>
            <option value="">Select a published assessment…</option>{assessments.map(assessment =>
              <option value={assessment.id} key={assessment.id}>{assessment.title} · {assessment.duration_minutes} min</option>)}
          </select></label>}
          {!jobsLoaded && <div className="d-card is-loading jobs-form-loading" role="status">Loading open jobs…</div>}
          {jobsLoaded && !jobs.length && <div className="d-empty">There are no open jobs to invite candidates to.</div>}
          {jobId && assessmentsLoading && <div className="d-card is-loading jobs-form-loading" role="status">Loading published assessments…</div>}
          {jobId && !assessmentsLoading && !assessments.length && <div className="d-empty">This job has no published assessments yet. Publish an assessment before inviting candidates.</div>}
        </section>}

        {step === 2 && <section className="invite-wizard-section">
          <h3>Select one or more candidates</h3>
          <label className="search-input"><Search size={16}/><input value={candidateSearch} onChange={event => setCandidateSearch(event.target.value)}
            placeholder="Search candidates by name or email" aria-label="Search candidates"/></label>
          {candidateLoadError && <div className="d-banner error" role="alert">{candidateLoadError}</div>}
          <div className="invite-candidate-results">
            {!candidateResultsReady ? <p className="candidate-muted" role="status">Searching candidates…</p> : null}
            {candidateResultsReady && candidateRows.map(candidate => <label key={candidate.id} className="invite-candidate-option">
              <input type="checkbox" checked={selectedKeys.has(candidate.id)} onChange={() => toggleCandidate(candidate)}/>
              <span><strong>{candidate.full_name}</strong><small>{candidate.email}</small></span>
            </label>)}
            {candidateResultsReady && !candidateRows.length && !candidateLoadError && <p className="candidate-muted">No existing candidates match.</p>}
          </div>
          <details className="invite-add-candidate">
            <summary>Add someone new</summary>
            <form onSubmit={addNewCandidate}>
              <label>Name<input value={newName} onChange={event => setNewName(event.target.value)} required/></label>
              <label>Email<input type="email" value={newEmail} onChange={event => setNewEmail(event.target.value)} required/></label>
              <button className="secondary-button">Add to invite list</button>
            </form>
          </details>
          <details className="invite-add-candidate">
            <summary>Paste a list of email addresses</summary>
            <label>Separate addresses with commas, spaces, or new lines
              <textarea rows={3} value={emailPaste} onChange={event => setEmailPaste(event.target.value)} placeholder="alex@example.com, sam@example.com"/>
            </label>
            <button type="button" className="secondary-button" onClick={addEmailList}>Add emails</button>
          </details>
          {selectedCandidates.length > 0 && <div className="invite-selected-list">
            <strong>{selectedCandidates.length} selected</strong>
            {selectedCandidates.map(selection => <span className="chip" key={selectionKey(selection)}>
              {selection.name} · {selection.email}
              <button type="button" aria-label={`Remove ${selection.name}`} onClick={() => setSelectedCandidates(current =>
                current.filter(item => selectionKey(item) !== selectionKey(selection)))}>×</button>
            </span>)}
          </div>}
        </section>}

        {step === 3 && <section className="invite-wizard-section">
          <h3>Message and expiry</h3>
          <label>Personal message<textarea maxLength={2000} rows={6} value={message} onChange={event => setMessage(event.target.value)}/></label>
          <label>Invitation expires after<select disabled={!expiryLoaded} value={expiresInDays} onChange={event => setExpiresInDays(Number(event.target.value))}>
            {[3, 7, 14, 30].map(days => <option value={days} key={days}>{days} days</option>)}
          </select></label>
          {!expiryLoaded && <p className="candidate-muted" role="status">Loading organization invitation settings…</p>}
          <div className="invite-review-card">
            <h4>Review invitation</h4>
            <p><strong>Job:</strong> {selectedJob?.title}</p>
            <p><strong>Assessment:</strong> {selectedAssessment?.title}</p>
            <p><strong>Candidates:</strong> {selectedCandidates.map(item => item.name).join(", ")}</p>
            <p><strong>Expires in:</strong> {expiresInDays} days</p>
          </div>
        </section>}

        {step === 4 && <section className="invite-wizard-section invite-results">
          <p>Each invitation is created separately. A failure for one candidate doesn’t stop the others.</p>
          {results?.map((result, index) => <article className="invite-result-card" key={`${result.email}-${index}`}>
            <div><strong>{selectedCandidates[index]?.name || result.email}</strong><small>{result.email || selectedCandidates[index]?.email}</small></div>
            <span className={`status ${result.emailSent ? "status-completed" : result.ok ? "status-pending" : "status-rejected"}`}>
              {result.emailSent ? "Email sent" : result.ok ? "Invitation created" : "Not invited"}
            </span>
            {result.ok && !result.emailSent && <p className="invite-result-error">
              Invitation created, email not sent: {result.error || "The email service could not send the invitation."}
            </p>}
            {!result.ok && result.error && <p className="invite-result-error">{result.error}</p>}
            {!result.ok && <button className="secondary-button" onClick={() => setStep(2)}>Review candidates</button>}
            {result.ok && !result.emailSent && result.link && <button className="secondary-button" onClick={() => copyLink(result.link)}>
              <Copy size={15}/>Copy link
            </button>}
          </article>)}
          {results?.length > 0 && results.every(result => result.ok && result.emailSent) &&
            <div className="d-banner" role="status">All invitation emails were sent successfully.</div>}
        </section>}
        {error && <div className="d-banner error" role="alert">{error}</div>}
      </div>
      <footer className="invite-wizard-footer">
        {step === 4 ? <button className="primary-button" onClick={close}>Done</button> : <>
          {step > 1 && <button className="secondary-button" disabled={busy} onClick={() => { setError(""); setStep(value => value - 1); }}>
            <ChevronLeft size={16}/>Back
          </button>}
          {step < 3 ? <button className="primary-button" disabled={!canContinue || busy} onClick={continueWizard}>
            Continue<ChevronRight size={16}/>
          </button> : <button className="primary-button" disabled={!expiryLoaded || busy || !selectedAssessment || !selectedCandidates.length}
            onClick={submitInvitations}>{busy ? "Sending…" : `Send ${selectedCandidates.length} invitation${selectedCandidates.length === 1 ? "" : "s"}`}
          </button>}
        </>}
      </footer>
    </section>
  </div>;
}


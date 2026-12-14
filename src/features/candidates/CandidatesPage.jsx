import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Edit3, Eye, FileUp, MailPlus, Plus, Search, ShieldAlert, Users } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { useDashboard } from "../dashboard/dashboardContext";
import { EmptyState, PageHeader, RowMenu, SearchInput } from "../../components/ui";
import {
  CANDIDATE_PAGE_SIZE, createCandidate, importCandidates, listCandidates,
  listExistingCandidateEmails,
} from "./candidatesApi";
import CandidateDrawer from "./CandidateDrawer";

const WRITERS = ["owner", "admin", "recruiter"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const initialsOf = name => String(name || "?").trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "?";
const dateLabel = value => value ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—";

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { cell += '"'; index++; }
      else quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(cell.trim()); cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index++;
      row.push(cell.trim()); cell = "";
      if (row.some(value => value)) rows.push(row);
      row = [];
    } else {
      cell += character;
    }
  }
  row.push(cell.trim());
  if (row.some(value => value)) rows.push(row);
  if (quoted) throw new Error("The CSV has an unfinished quoted field.");
  if (rows.length < 2) throw new Error("The CSV needs a header row and at least one candidate.");

  const headers = rows[0].map(value => value.replace(/^\uFEFF/, "").toLowerCase());
  const nameIndex = headers.indexOf("full_name");
  const emailIndex = headers.indexOf("email");
  if (nameIndex < 0 || emailIndex < 0) throw new Error("The CSV must include full_name and email columns.");
  const seen = new Set();
  return rows.slice(1).map((values, index) => {
    const full_name = values[nameIndex] ?? "";
    const email = String(values[emailIndex] ?? "").trim().toLowerCase();
    let issue = "";
    if (!full_name.trim()) issue = "Name is required.";
    else if (!EMAIL_PATTERN.test(email)) issue = "Email is invalid.";
    else if (seen.has(email)) issue = "Duplicate in this file.";
    seen.add(email);
    return { full_name: full_name.trim(), email, rowNumber: index + 2, issue };
  });
}

function AddCandidateModal({ orgId, close, onSaved, toast }) {
  const [values, setValues] = useState({
    full_name: "", email: "", phone: "", location: "", years_experience: "",
    github_url: "", portfolio_url: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKeyDown = event => { if (event.key === "Escape" && !busy) close(); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, close]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await createCandidate(supabase, orgId, values);
      toast(result.created ? "Candidate added" : "A candidate with this email already exists");
      onSaved();
      close();
    } catch (reason) {
      setError(reason.message || "Could not add this candidate.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop candidate-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !busy) close();
  }}>
    <section className="candidate-modal" role="dialog" aria-modal="true" aria-labelledby="add-candidate-title">
      <header><div><small>CANDIDATE PROFILE</small><h2 id="add-candidate-title">Add candidate</h2></div>
        <button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={close}>×</button></header>
      <form onSubmit={submit}>
        <div className="candidate-form-grid">
          <label>Full name<input required autoFocus maxLength="160" value={values.full_name}
            onChange={event => setValues(current => ({ ...current, full_name: event.target.value }))}/></label>
          <label>Email<input type="email" required autoComplete="email" value={values.email}
            onChange={event => setValues(current => ({ ...current, email: event.target.value }))}/></label>
          <label>Phone<input type="tel" autoComplete="tel" value={values.phone}
            onChange={event => setValues(current => ({ ...current, phone: event.target.value }))}/></label>
          <label>Location<input value={values.location}
            onChange={event => setValues(current => ({ ...current, location: event.target.value }))}/></label>
          <label>Years of experience<input type="number" min="0" max="60" step="0.5" value={values.years_experience}
            onChange={event => setValues(current => ({ ...current, years_experience: event.target.value }))}/></label>
          <label>GitHub URL<input type="url" placeholder="https://" value={values.github_url}
            onChange={event => setValues(current => ({ ...current, github_url: event.target.value }))}/></label>
          <label className="candidate-field-wide">Portfolio URL<input type="url" placeholder="https://" value={values.portfolio_url}
            onChange={event => setValues(current => ({ ...current, portfolio_url: event.target.value }))}/></label>
        </div>
        {error && <div className="d-banner error" role="alert">{error}</div>}
        <footer><button type="button" className="secondary-button" disabled={busy} onClick={close}>Cancel</button>
          <button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Add candidate"}</button></footer>
      </form>
    </section>
  </div>;
}

function CsvImportModal({ orgId, close, onImported, toast }) {
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const validRows = useMemo(() => rows.filter(row => !row.issue), [rows]);

  async function loadFile(file) {
    if (!file) return;
    setBusy(true);
    setRows([]);
    setError("");
    setResult("");
    setFileName(file.name);
    try {
      const parsed = parseCsv(await file.text());
      const existing = await listExistingCandidateEmails(supabase, orgId, parsed.filter(row => !row.issue).map(row => row.email));
      setRows(parsed.map(row => ({
        ...row,
        issue: row.issue || (existing.has(row.email) ? "Already in this organization." : ""),
      })));
    } catch (reason) {
      setError(reason.message || "Could not read this CSV file.");
    } finally {
      setBusy(false);
    }
  }

  async function importRows() {
    if (!validRows.length) return;
    setBusy(true);
    setError("");
    try {
      const imported = await importCandidates(supabase, orgId, validRows);
      const skipped = rows.length - validRows.length + imported.skipped;
      setResult(`${imported.inserted} added · ${skipped} skipped`);
      toast(`${imported.inserted} candidates imported`);
      onImported();
    } catch (reason) {
      setError(reason.message || "Could not import candidates.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop candidate-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !busy) close();
  }}>
    <section className="candidate-modal csv-import-modal" role="dialog" aria-modal="true" aria-labelledby="csv-import-title">
      <header><div><small>CSV IMPORT</small><h2 id="csv-import-title">Import candidates</h2></div>
        <button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={close}>×</button></header>
      <p>Choose a CSV with <code>full_name,email</code> columns. Existing and duplicate emails are skipped.</p>
      <label className="csv-file-picker">Choose CSV file<input type="file" accept=".csv,text/csv" disabled={busy}
        onChange={event => loadFile(event.target.files?.[0])}/></label>
      {fileName && <small className="candidate-muted">{fileName}</small>}
      {busy && <div className="d-card is-loading jobs-form-loading" role="status">Reading candidate list…</div>}
      {error && <div className="d-banner error" role="alert">{error}</div>}
      {result && <div className="d-banner" role="status">{result}</div>}
      {rows.length > 0 && <div className="table-wrap csv-preview-table"><table>
        <thead><tr><th>Row</th><th>Name</th><th>Email</th><th>Import status</th></tr></thead>
        <tbody>{rows.slice(0, 100).map(row => <tr key={row.rowNumber}><td>{row.rowNumber}</td><td>{row.full_name || "—"}</td><td>{row.email || "—"}</td>
          <td>{row.issue ? <span className="status status-rejected">{row.issue}</span> : <span className="status status-completed">Ready</span>}</td></tr>)}</tbody>
      </table></div>}
      {rows.length > 100 && <p className="candidate-muted">Showing the first 100 rows in the preview; all valid rows will be imported.</p>}
      <footer><button type="button" className="secondary-button" disabled={busy} onClick={close}>Close</button>
        <button type="button" className="primary-button" disabled={busy || !validRows.length} onClick={importRows}>
          {busy ? "Importing…" : `Import ${validRows.length} candidate${validRows.length === 1 ? "" : "s"}`}
        </button></footer>
    </section>
  </div>;
}

export default function CandidatesPage({ toast }) {
  const { candidateId } = useParams();
  const navigate = useNavigate();
  const { org, role } = useAuth();
  const { refresh: refreshDashboard } = useDashboard();
  const canWrite = WRITERS.includes(role);
  const orgId = org?.id ?? "";
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const requestKey = `${orgId}:${debouncedSearch}:${page}:${refresh}`;
  const current = result?.key === requestKey ? result : null;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!orgId) return;
    let active = true;
    listCandidates(supabase, orgId, { search: debouncedSearch, page })
      .then(data => { if (active) setResult({ key: requestKey, ...data }); })
      .catch(reason => { if (active) setResult({ key: requestKey, error: reason.message || "Could not load candidates." }); });
    return () => { active = false; };
  }, [orgId, debouncedSearch, page, refresh, requestKey]);

  function reload() {
    setRefresh(value => value + 1);
    refreshDashboard();
  }

  const pages = Math.max(1, Math.ceil((current?.count ?? 0) / CANDIDATE_PAGE_SIZE));

  return <div className="ui-page">
    <PageHeader eyebrow="Recruitment" title="Candidates"
      description="Manage candidate profiles and follow their assessment progress. Scores are decision support only; people make every hiring decision."
      actions={canWrite && <>
        <button className="secondary-button" onClick={() => setShowImport(true)}><FileUp size={16}/>Import CSV</button>
        <button className="primary-button" onClick={() => setShowAdd(true)}><Plus size={17}/>Add candidate</button>
      </>}/>
    <div className="ui-toolbar">
      <SearchInput value={search} onChange={setSearch} placeholder="Search name or email…"/>
      <span className="ui-count">{current?.count ?? "—"} candidate{current?.count === 1 ? "" : "s"}</span>
    </div>
    {!current ? <div className="ui-card is-loading" role="status">Loading candidates…</div>
      : current.error ? <div className="d-banner error" role="alert">{current.error}</div>
        : current.candidates.length === 0 ? <section className="ui-card">
          <EmptyState
            icon={search ? Search : Users}
            title={search ? "No matches" : "No candidates yet"}
            description={search ? "Try a different name or email." : "Add a candidate or import a CSV to build your talent pool."}
            action={!search && canWrite ? { label: "Add candidate", icon: Plus, onClick: () => setShowAdd(true) } : undefined}
          />
        </section> : <section className="ui-card">
          <div className="ui-table-wrap"><table className="ui-table">
            <thead><tr><th>Candidate</th><th>Experience</th><th>Applications</th><th>Best score</th><th>Last activity</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{current.candidates.map(candidate => <tr key={candidate.id}>
              <td><Link className="ui-cell-person ui-cell-link" to={`/candidates/${candidate.id}`}>
                <span className="avatar">{initialsOf(candidate.full_name)}</span>
                <span className="ui-cell"><strong>{candidate.full_name}</strong><small>{candidate.email}</small></span>
              </Link></td>
              <td>{candidate.years_experience == null ? "—" : `${Number(candidate.years_experience)} yrs`}</td>
              <td>{candidate.application_count}</td>
              <td>{candidate.best_score == null ? "—" : <strong className="ui-score">{Number(candidate.best_score).toFixed(1)}%</strong>}</td>
              <td>{dateLabel(candidate.last_activity)}</td>
              <td className="ui-end"><RowMenu label={`Actions for ${candidate.full_name}`} items={[
                { label: "View", icon: Eye, onClick: () => navigate(`/candidates/${candidate.id}`) },
                ...(canWrite ? [
                  { label: "Invite to assessment", icon: MailPlus, onClick: () => navigate(`/candidates/${candidate.id}`) },
                  { label: "Edit", icon: Edit3, onClick: () => navigate(`/candidates/${candidate.id}`) },
                ] : []),
                ...(["owner", "admin"].includes(role)
                  ? [{ label: "Anonymize", icon: ShieldAlert, danger: true, onClick: () => navigate(`/candidates/${candidate.id}`) }]
                  : []),
              ]}/></td>
            </tr>)}</tbody>
          </table></div>
          <div className="ui-pager"><span>{current.count} candidate{current.count === 1 ? "" : "s"}</span>
            <div><button className="secondary-button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button className="secondary-button" disabled={page >= pages} onClick={() => setPage(value => value + 1)}>Next</button></div>
          </div>
        </section>}

    {showAdd && <AddCandidateModal orgId={orgId} close={() => setShowAdd(false)} onSaved={reload} toast={toast}/>}
    {showImport && <CsvImportModal orgId={orgId} close={() => setShowImport(false)} onImported={reload} toast={toast}/>}
    {candidateId && <CandidateDrawer candidateId={candidateId} orgId={orgId} role={role} toast={toast}
      onClose={() => navigate("/candidates")} onChanged={reload}/>}
  </div>;
}

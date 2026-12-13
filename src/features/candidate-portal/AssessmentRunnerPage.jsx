import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/authContext";
import { supabase } from "../../lib/supabase";
import AssessmentRunner from "./AssessmentRunner";
import { hasAnswer } from "./answerUtils";
import { getAssessmentForRun, getSubmission, listAnswers, saveAnswer, submitAssessment, uploadSubmissionFile } from "./portalApi";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toAnswerMap(rows, tasks) {
  const taskIds = new Set(tasks.map(task => task.id));
  const answers = {};
  for (const row of rows) {
    if (!taskIds.has(row.task_id)) continue;
    answers[row.task_id] = {
      answer_text: row.answer_text || "",
      answer_code: row.answer_code || "",
      language: row.language || "",
      selected_options: Array.isArray(row.selected_options) ? row.selected_options : [],
      repo_url: row.repo_url || "",
      files: row.submission_files || [],
    };
  }
  return answers;
}

export default function AssessmentRunnerPage() {
  const { submissionId } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState(null);
  const [answers, setAnswers] = useState({});
  const [saveStatus, setSaveStatus] = useState("Saved just now");
  const [offline, setOffline] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [now, setNow] = useState(Date.now());
  const dirtyRef = useRef(new Map());
  const inFlightRef = useRef(new Map());
  const answersRef = useRef({});
  const pendingUploadsRef = useRef(0);
  const uploadsRef = useRef(new Set());
  const versionRef = useRef(0);
  const debounceTimersRef = useRef(new Map());
  const retryTimerRef = useRef(null);
  const submitLockRef = useRef(false);
  const automaticSubmitRef = useRef(false);
  const flushAllRef = useRef(async () => true);
  const submitRef = useRef(async () => false);
  const remainingRef = useRef(null);
  const userId = session?.user?.id;
  const validSubmissionId = UUID_PATTERN.test(submissionId || "");
  const current = loaded?.key === `${userId}:${submissionId}` ? loaded : null;

  useEffect(() => {
    if (!validSubmissionId || !userId) return undefined;
    const key = `${userId}:${submissionId}`;
    let active = true;
    answersRef.current = {};
    dirtyRef.current.clear();
    inFlightRef.current.clear();
    automaticSubmitRef.current = false;
    submitLockRef.current = false;

    async function loadRun() {
      const submission = await getSubmission(supabase, submissionId);
      if (!submission) throw new Error("Assessment submission not found.");
      if (submission.status !== "in_progress") {
        if (active) navigate(`/candidate/submitted/${submission.id}`, { replace: true });
        return;
      }
      const run = await getAssessmentForRun(supabase, submission.invitation_id);
      if (!run) throw new Error("Assessment submission not found.");
      const rows = await listAnswers(supabase, submission.id);
      if (active) {
        const restoredAnswers = toAnswerMap(rows, run.tasks);
        answersRef.current = restoredAnswers;
        setAnswers(restoredAnswers);
        setSaveError("");
        setSubmitError("");
        setLoaded({ key, data: { submission, ...run } });
      }
    }

    loadRun().catch(error => {
      if (active) setLoaded({ key, error: error.message || "Could not load this assessment." });
    });
    return () => { active = false; };
  }, [validSubmissionId, submissionId, userId, navigate]);

  const data = current?.data;
  const deadline = data
    ? new Date(data.submission.started_at).getTime() + data.assessment.duration_minutes * 60 * 1000
    : null;
  const remainingSeconds = deadline == null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
  remainingRef.current = remainingSeconds;

  useEffect(() => {
    if (!data) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [data]);

  function clearDebounce(taskId) {
    const timer = debounceTimersRef.current.get(taskId);
    if (timer) window.clearTimeout(timer);
    debounceTimersRef.current.delete(taskId);
  }

  function scheduleRetry() {
    if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    retryTimerRef.current = window.setTimeout(() => {
      void flushAllRef.current();
    }, 3000);
  }

  async function flushTask(taskId) {
    clearDebounce(taskId);
    const activeSave = inFlightRef.current.get(taskId);
    if (activeSave) {
      const saved = await activeSave;
      if (!saved) return false;
      return dirtyRef.current.has(taskId) ? flushTask(taskId) : true;
    }
    const entry = dirtyRef.current.get(taskId);
    if (!entry || !data) return true;

    setSaveStatus("Saving…");
    const savePromise = saveAnswer(supabase, {
      ...entry.answer,
      submission_id: data.submission.id,
      task_id: taskId,
    }).then(() => {
      if (dirtyRef.current.get(taskId)?.version === entry.version) dirtyRef.current.delete(taskId);
      setSaveError("");
      if (dirtyRef.current.size === 0) {
        setOffline(false);
        setSaveStatus("Saved just now");
      }
      return true;
    }).catch(error => {
      const retryable = !error.code && (!error.status || error.status >= 500);
      if (retryable) {
        setOffline(true);
        setSaveStatus("Offline, retrying");
        scheduleRetry();
      } else {
        setOffline(false);
        setSaveStatus("Save failed");
        setSaveError(error.message || "An answer could not be saved.");
      }
      return false;
    }).finally(() => {
      inFlightRef.current.delete(taskId);
    });
    inFlightRef.current.set(taskId, savePromise);
    const saved = await savePromise;
    if (!saved) return false;
    return dirtyRef.current.has(taskId) ? flushTask(taskId) : true;
  }

  async function flushAll() {
    const taskIds = [...new Set([...dirtyRef.current.keys(), ...inFlightRef.current.keys()])];
    if (!taskIds.length) return true;
    const outcomes = await Promise.all(taskIds.map(taskId => flushTask(taskId)));
    return outcomes.every(Boolean);
  }
  flushAllRef.current = flushAll;

  function updateAnswerState(taskId, patch) {
    const updated = {
      ...answersRef.current,
      [taskId]: { ...(answersRef.current[taskId] || {}), ...patch },
    };
    answersRef.current = updated;
    setAnswers(updated);
  }

  function handleAnswerChange(taskId, patch) {
    if (submitLockRef.current) return;
    const nextAnswer = { ...(answersRef.current[taskId] || {}), ...patch };
    updateAnswerState(taskId, patch);
    versionRef.current += 1;
    dirtyRef.current.set(taskId, { answer: nextAnswer, version: versionRef.current });
    setSaveError("");
    setSaveStatus("Saving…");
    clearDebounce(taskId);
    const timer = window.setTimeout(() => { void flushTask(taskId); }, 1500);
    debounceTimersRef.current.set(taskId, timer);
  }

  async function handleFileUpload(taskId, file) {
    if (submitLockRef.current) throw new Error("Your assessment is being submitted.");
    if (!data) throw new Error("Assessment submission is not ready.");
    pendingUploadsRef.current += 1;
    const upload = uploadSubmissionFile(supabase, {
      submission: data.submission,
      taskId,
      file,
      answer: answersRef.current[taskId] || {},
    });
    uploadsRef.current.add(upload);
    try {
      const savedFile = await upload;
      updateAnswerState(taskId, { files: [...(answersRef.current[taskId]?.files || []), savedFile] });
    } finally {
      pendingUploadsRef.current -= 1;
      uploadsRef.current.delete(upload);
    }
  }

  async function completeSubmission(automatic = false) {
    if (!data || submitLockRef.current) return false;
    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError("");
    const uploadResults = await Promise.all([...uploadsRef.current].map(upload =>
      upload.then(() => true, () => false)));
    const saved = await flushAllRef.current();
    if (uploadResults.some(result => !result) && !automatic) {
      setSubmitError("A file could not be uploaded. Please retry it before submitting.");
      setSubmitting(false);
      submitLockRef.current = false;
      return false;
    }
    if (!saved && !automatic) {
      setSubmitError("Some answers could not be saved. Check your connection and try again before submitting.");
      setSubmitting(false);
      submitLockRef.current = false;
      return false;
    }
    try {
      await submitAssessment(supabase, data.submission.id);
      dirtyRef.current.clear();
      navigate(`/candidate/submitted/${data.submission.id}`, { replace: true });
      return true;
    } catch (error) {
      if (/already submitted/i.test(error.message || "")) {
        navigate(`/candidate/submitted/${data.submission.id}`, { replace: true });
        return true;
      }
      setSubmitError(error.message || "Could not submit your assessment. Please try again.");
      setSubmitting(false);
      submitLockRef.current = false;
      return false;
    }
  }
  submitRef.current = completeSubmission;

  useEffect(() => {
    if (!data || remainingSeconds !== 0 || automaticSubmitRef.current) return;
    automaticSubmitRef.current = true;
    void submitRef.current(true);
  }, [data, remainingSeconds]);

  useEffect(() => {
    if (!data) return undefined;
    function beforeUnload(event) {
      if (!dirtyRef.current.size && !inFlightRef.current.size && !pendingUploadsRef.current) return;
      void flushAllRef.current();
      event.preventDefault();
      event.returnValue = "";
    }
    function visibilityChange() {
      if (document.visibilityState === "hidden") void flushAllRef.current();
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", visibilityChange);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", visibilityChange);
    };
  }, [data]);

  useEffect(() => {
    if (!showConfirmation) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape" && !submitting) setShowConfirmation(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [showConfirmation, submitting]);

  useEffect(() => {
    function online() {
      setOffline(false);
      if (remainingRef.current === 0) void submitRef.current(true);
      else void flushAllRef.current();
    }
    function offlineHandler() {
      setOffline(true);
      setSaveStatus("Offline, retrying");
    }
    window.addEventListener("online", online);
    window.addEventListener("offline", offlineHandler);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offlineHandler);
    };
  }, []);

  useEffect(() => () => {
    for (const timer of debounceTimersRef.current.values()) window.clearTimeout(timer);
    if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
  }, []);

  if (!validSubmissionId) return <div className="d-banner error" role="alert">This assessment link is invalid.</div>;
  if (!current) return <section className="portal-card is-loading" role="status">Loading your assessment…</section>;
  if (current.error) return <div className="d-banner error" role="alert">{current.error}</div>;
  if (!data) return <section className="portal-card is-loading" role="status">Opening your assessment…</section>;

  const unanswered = data.tasks.filter(task => !hasAnswer(task, answers[task.id]));

  return <>
    {saveError && <div className="d-banner error runner-error" role="alert">{saveError}</div>}
    {submitError && <div className="d-banner error runner-error" role="alert">{submitError}</div>}
    <AssessmentRunner assessment={data.assessment} tasks={data.tasks} answers={answers}
      remainingSeconds={remainingSeconds} saveStatus={saveStatus} offline={offline}
      submitting={submitting} onAnswerChange={handleAnswerChange} onFileUpload={handleFileUpload}
      onTaskSwitch={taskId => { if (taskId) void flushTask(taskId); }}
      onSubmit={() => setShowConfirmation(true)}/>
    {showConfirmation && <div className="runner-modal-backdrop" role="presentation">
      <section className="runner-confirmation" role="dialog" aria-modal="true" aria-labelledby="runner-confirm-title">
        <h2 id="runner-confirm-title">Submit your assessment?</h2>
        {unanswered.length
          ? <><p>You have {unanswered.length} unanswered {unanswered.length === 1 ? "task" : "tasks"}:</p>
            <ul>{unanswered.map(task => <li key={task.id}>{task.title}</li>)}</ul></>
          : <p>All tasks have an answer. You can submit only once.</p>}
        {submitError && <div className="d-banner error" role="alert">{submitError}</div>}
        <div className="runner-confirm-actions">
          <button type="button" className="secondary-button" disabled={submitting} autoFocus onClick={() => setShowConfirmation(false)}>Keep working</button>
          <button type="button" className="primary-button" disabled={submitting} onClick={() => void completeSubmission(false)}>
            {submitting ? "Submitting…" : "Submit assessment"}
          </button>
        </div>
      </section>
    </div>}
  </>;
}

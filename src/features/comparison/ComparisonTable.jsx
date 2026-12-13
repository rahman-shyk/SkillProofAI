import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Legend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer,
} from "recharts";

const COLORS = ["#6b4eff", "#e08718", "#15856b", "#d34f76"];

function numberOrNull(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function bestIndex(values, direction = "high") {
  const numbers = values.map(numberOrNull);
  const available = numbers.filter(value => value != null);
  if (available.length < 2) return -1;
  const target = direction === "low" ? Math.min(...available) : Math.max(...available);
  if (numbers.filter(value => value != null && Math.abs(value - target) < 0.0001).length !== 1) return -1;
  return numbers.findIndex(value => value != null && Math.abs(value - target) < 0.0001);
}

function formatDuration(seconds) {
  if (seconds == null) return "n/a";
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m ${remaining}s`;
}

function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "?";
}

function CandidateHeading({ candidate, index, checked, onCheck, canReview }) {
  const evaluation = candidate.evaluation;
  const score = numberOrNull(evaluation?.final_percentage ?? evaluation?.percentage ?? candidate.score);
  return <div className="comparison-candidate-heading">
    <span className={`avatar comparison-avatar comparison-avatar--${index}`}>{initials(candidate.full_name)}</span>
    <strong>{candidate.full_name || "Deleted candidate"}</strong>
    <span className={`status status-${candidate.stage === "shortlisted" ? "shortlisted" : candidate.stage === "rejected" ? "rejected" : "pending"}`}>
      {(candidate.stage || "Unavailable").replaceAll("_", " ")}
    </span>
    {canReview && <label className="comparison-shortlist-check">
      <input type="checkbox" checked={checked} disabled={!evaluation} onChange={() => onCheck(candidate.application_id)}/>
      Shortlist
    </label>}
    <Link className="text-button comparison-report-link" to={`/reports/${candidate.application_id}`}>Open report</Link>
    <span className="comparison-heading-score">{score == null ? "n/a" : `${score.toFixed(1)}%`}</span>
  </div>;
}

function ValueRow({ label, values, children, direction = "high" }) {
  const winner = bestIndex(values, direction);
  return <tr>
    <th scope="row">{label}</th>
    {values.map((value, index) => <td className={winner === index ? "comparison-best" : ""} key={index}>
      {children(value, index)}
    </td>)}
  </tr>;
}

function SkillCell({ skill }) {
  if (!skill || skill.score == null) return <span className="comparison-muted">n/a</span>;
  const score = Number(skill.score);
  const target = numberOrNull(skill.target_score);
  const delta = target == null ? null : score - target;
  return <div className={`comparison-skill-value ${target != null && score < target ? "is-below" : ""}`}>
    <div className="comparison-skill-top">
      <strong>{score.toFixed(1)}%</strong>
      <span>{delta == null ? "No target" : `${delta > 0 ? "+" : ""}${delta.toFixed(1)} vs target`}</span>
    </div>
    <div className="comparison-skill-track">
      <i style={{ width: `${Math.min(100, Math.max(0, score))}%` }}/>
      {target != null && <u style={{ left: `${Math.min(100, Math.max(0, target))}%` }} title={`Target ${target}%`}/>}
    </div>
  </div>;
}

function InsightCell({ candidate, kind }) {
  const items = (candidate.insights ?? []).filter(insight => insight.kind === kind).slice(0, 3);
  return items.length
    ? <ul className="comparison-insights">{items.map((item, index) => <li key={`${item.position}-${index}`}>{item.body}</li>)}</ul>
    : <span className="comparison-muted">No {kind === "strength" ? "strengths" : "improvements"} recorded</span>;
}

export default function ComparisonTable({
  candidates,
  sameAssessment,
  canReview,
  shortlistIds,
  onToggleShortlist,
}) {
  const skills = useMemo(() => {
    const skillMap = new Map();
    for (const candidate of candidates) {
      for (const skill of candidate.skills ?? []) {
        if (!skillMap.has(skill.skill_id)) skillMap.set(skill.skill_id, { skill_id: skill.skill_id, name: skill.name });
      }
    }
    return [...skillMap.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [candidates]);

  const radarData = useMemo(() => skills.map(skill => {
    const values = { skill: skill.name };
    candidates.forEach((candidate, index) => {
      const found = candidate.skills?.find(item => item.skill_id === skill.skill_id);
      values[`candidate${index}`] = numberOrNull(found?.score);
    });
    return values;
  }), [candidates, skills]);

  const taskRows = useMemo(() => {
    if (!sameAssessment) return [];
    const taskMap = new Map();
    for (const candidate of candidates) {
      for (const task of candidate.tasks ?? []) {
        if (!taskMap.has(task.task_id)) taskMap.set(task.task_id, {
          task_id: task.task_id,
          title: task.title,
          position: task.position,
          max_points: task.assessment_tasks?.max_points ?? task.max_points ?? task.max_score,
        });
      }
    }
    return [...taskMap.values()].sort((a, b) => a.position - b.position);
  }, [candidates, sameAssessment]);

  const scoreValues = candidates.map(candidate =>
    candidate.evaluation?.final_percentage ?? candidate.evaluation?.percentage ?? candidate.score);
  const confidenceValues = candidates.map(candidate => {
    const value = numberOrNull(candidate.evaluation?.confidence);
    return value == null ? null : value * 100;
  });
  const timeValues = candidates.map(candidate => candidate.time_spent_seconds);

  return <div className="comparison-matrix-wrap">
    <table className="comparison-matrix">
      <thead>
        <tr>
          <th className="comparison-sticky-column" scope="col">Performance</th>
          {candidates.map((candidate, index) => <th scope="col" key={candidate.application_id}>
            <CandidateHeading
              candidate={candidate}
              index={index}
              checked={shortlistIds.includes(candidate.application_id)}
              onCheck={onToggleShortlist}
              canReview={canReview}
            />
          </th>)}
        </tr>
      </thead>
      <tbody>
        <ValueRow label="Overall score" values={scoreValues}>
          {value => value == null ? <span className="comparison-muted">n/a</span>
            : <div className="comparison-score-cell">
              <strong className="comparison-big-score">{Number(value).toFixed(1)}%</strong>
              <span className="comparison-score-track" aria-label={`Overall score ${Number(value).toFixed(1)} percent`}>
                <i style={{ width: `${Math.min(100, Math.max(0, Number(value)))}%` }}/>
              </span>
            </div>}
        </ValueRow>
        <ValueRow label="Advisory band" values={candidates.map(candidate => candidate.evaluation?.advisory_band)}>
          {value => value ? <span className={`ui-chip eval-band eval-band--${value}`}>{value}</span> : <span className="comparison-muted">n/a</span>}
        </ValueRow>
        <ValueRow label="Confidence" values={confidenceValues}>
          {value => value == null ? <span className="comparison-muted">n/a</span> : <strong>{Number(value).toFixed(0)}%</strong>}
        </ValueRow>
        <ValueRow label="Review status" values={candidates.map(candidate => candidate.evaluation?.review_status)}>
          {value => value ? <span className="status status-pending">{value.replaceAll("_", " ")}</span> : <span className="comparison-muted">n/a</span>}
        </ValueRow>
        <ValueRow label="Time spent" values={timeValues} direction="low">
          {(value, index) => <span>{formatDuration(value)}{candidates[index].auto_submitted ? <small className="comparison-auto-submitted">Auto-submitted</small> : null}</span>}
        </ValueRow>
        <tr className="comparison-group-row"><th colSpan={candidates.length + 1}>Skills</th></tr>
        {skills.map(skill => {
          const values = candidates.map(candidate =>
            candidate.skills?.find(item => item.skill_id === skill.skill_id)?.score);
          const winner = bestIndex(values);
          return <tr key={skill.skill_id}>
            <th className="comparison-sticky-column comparison-row-label" scope="row">{skill.name}</th>
            {candidates.map((candidate, index) => <td className={winner === index ? "comparison-best" : ""} key={candidate.application_id}>
              <SkillCell skill={candidate.skills?.find(item => item.skill_id === skill.skill_id)}/>
            </td>)}
          </tr>;
        })}
        <tr className="comparison-group-row"><th colSpan={candidates.length + 1}>Tasks</th></tr>
        {!sameAssessment
          ? <tr><th className="comparison-sticky-column" scope="row">Task scores</th><td colSpan={candidates.length}>
            <p className="d-banner comparison-info">Different assessments: task scores hidden.</p>
          </td></tr>
          : taskRows.map(task => {
            const taskScores = candidates.map(candidate => {
              const found = candidate.tasks?.find(item => item.task_id === task.task_id);
              return found?.max_score ? (Number(found.score) / Number(found.max_score)) * 100 : null;
            });
            const winner = bestIndex(taskScores);
            return <tr key={task.task_id}>
              <th className="comparison-sticky-column comparison-row-label" scope="row">{task.title}</th>
              {candidates.map((candidate, index) => {
                const found = candidate.tasks?.find(item => item.task_id === task.task_id);
                return <td className={winner === index ? "comparison-best" : ""} key={candidate.application_id}>
                  {found ? <span>{Number(found.score).toFixed(1)} / {Number(found.max_score).toFixed(1)}</span> : <span className="comparison-muted">n/a</span>}
                </td>;
              })}
            </tr>;
          })}
        <tr className="comparison-group-row"><th colSpan={candidates.length + 1}>Top strengths</th></tr>
        <tr>
          <th className="comparison-sticky-column" scope="row">Strengths</th>
          {candidates.map(candidate => <td key={candidate.application_id}><InsightCell candidate={candidate} kind="strength"/></td>)}
        </tr>
        <tr className="comparison-group-row"><th colSpan={candidates.length + 1}>Top improvements</th></tr>
        <tr>
          <th className="comparison-sticky-column" scope="row">Improvements</th>
          {candidates.map(candidate => <td key={candidate.application_id}><InsightCell candidate={candidate} kind="improvement"/></td>)}
        </tr>
      </tbody>
    </table>
    {radarData.length > 0 && <section className="d-card comparison-radar">
      <div className="eval-section-heading"><div><h2>Skill profile</h2><p>Scores by skill across selected candidates</p></div></div>
      <div className="comparison-radar-chart">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={radarData} outerRadius="72%">
            <PolarGrid/>
            <PolarAngleAxis dataKey="skill"/>
            <PolarRadiusAxis domain={[0, 100]} angle={30}/>
            {candidates.map((candidate, index) => <Radar
              key={candidate.application_id}
              name={candidate.full_name || "Deleted candidate"}
              dataKey={`candidate${index}`}
              stroke={COLORS[index]}
              fill={COLORS[index]}
              fillOpacity={0.14}
            />)}
            <Legend/>
          </RadarChart>
        </ResponsiveContainer>
      </div>
    </section>}
  </div>;
}

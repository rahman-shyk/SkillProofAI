import { Plus, Trash2 } from "lucide-react";

const TYPES = ["unit_test", "output_match", "lint", "keyword"];

function emptySpec(type) {
  if (type === "unit_test") return { language: "javascript", test_code: "", function_name: "" };
  if (type === "output_match") return { input: "", expected: "", trim: true };
  if (type === "lint") return { rules: [] };
  return { must_include: [], must_not_include: [], case_sensitive: false };
}

function listValue(value) {
  return Array.isArray(value) ? value.join(", ") : "";
}

function updateCheck(checks, id, update, onChange) {
  onChange(checks.map(check => check.local_id === id ? { ...check, ...update } : check));
}

export default function CheckEditor({ checks, onChange, readOnly = false }) {
  function addCheck() {
    onChange([...checks, {
      local_id: crypto.randomUUID(),
      name: "New check",
      check_type: "output_match",
      spec: emptySpec("output_match"),
      points: 1,
    }]);
  }

  function changeType(check, check_type) {
    if (!window.confirm("Changing the check type resets its specification. Continue?")) return;
    updateCheck(checks, check.local_id, { check_type, spec: emptySpec(check_type) }, onChange);
  }

  return <div className="assessment-checks">
    {checks.map(check => {
      const changeSpec = update => updateCheck(checks, check.local_id, { spec: { ...check.spec, ...update } }, onChange);
      return <article className="assessment-check-card" key={check.local_id}>
        <div className="assessment-check-heading">
          <strong>{check.name || "Untitled check"}</strong>
          {!readOnly && <button type="button" className="icon-button" aria-label={`Remove ${check.name || "check"}`}
            onClick={() => onChange(checks.filter(row => row.local_id !== check.local_id))}><Trash2 size={16}/></button>}
        </div>
        <div className="assessment-form-grid">
          <label>Check name<input value={check.name} disabled={readOnly} onChange={event => updateCheck(checks, check.local_id, { name: event.target.value }, onChange)} /></label>
          <label>Type<select value={check.check_type} disabled={readOnly} onChange={event => changeType(check, event.target.value)}>
            {TYPES.map(type => <option value={type} key={type}>{type.replaceAll("_", " ")}</option>)}
          </select></label>
          <label>Points<input type="number" min="0" step="0.5" value={check.points} disabled={readOnly}
            onChange={event => updateCheck(checks, check.local_id, { points: event.target.value }, onChange)} /></label>
        </div>
        {check.check_type === "unit_test" && <div className="assessment-form-grid">
          <label>Language<input value={check.spec.language ?? ""} disabled={readOnly} onChange={event => changeSpec({ language: event.target.value })}/></label>
          <label>Function name<input value={check.spec.function_name ?? ""} disabled={readOnly} onChange={event => changeSpec({ function_name: event.target.value })}/></label>
          <label className="assessment-grid-wide">Test code<textarea rows="5" className="assessment-code" value={check.spec.test_code ?? ""} disabled={readOnly}
            onChange={event => changeSpec({ test_code: event.target.value })}/></label>
        </div>}
        {check.check_type === "output_match" && <div className="assessment-form-grid">
          <label>Input<textarea rows="3" value={check.spec.input ?? ""} disabled={readOnly} onChange={event => changeSpec({ input: event.target.value })}/></label>
          <label>Expected output<textarea rows="3" value={check.spec.expected ?? ""} disabled={readOnly} onChange={event => changeSpec({ expected: event.target.value })}/></label>
          <label className="assessment-inline-check"><input type="checkbox" checked={check.spec.trim !== false} disabled={readOnly}
            onChange={event => changeSpec({ trim: event.target.checked })}/> Trim whitespace</label>
        </div>}
        {check.check_type === "lint" && <label className="assessment-field">Rules (comma-separated)
          <input value={listValue(check.spec.rules)} disabled={readOnly}
            onChange={event => changeSpec({ rules: event.target.value.split(",").map(value => value.trim()).filter(Boolean) })}/>
        </label>}
        {check.check_type === "keyword" && <div className="assessment-form-grid">
          <label>Must include (comma-separated)<input value={listValue(check.spec.must_include)} disabled={readOnly}
            onChange={event => changeSpec({ must_include: event.target.value.split(",").map(value => value.trim()).filter(Boolean) })}/></label>
          <label>Must not include<input value={listValue(check.spec.must_not_include)} disabled={readOnly}
            onChange={event => changeSpec({ must_not_include: event.target.value.split(",").map(value => value.trim()).filter(Boolean) })}/></label>
          <label className="assessment-inline-check"><input type="checkbox" checked={Boolean(check.spec.case_sensitive)} disabled={readOnly}
            onChange={event => changeSpec({ case_sensitive: event.target.checked })}/> Case-sensitive</label>
        </div>}
      </article>;
    })}
    {!readOnly && <button type="button" className="secondary-button" onClick={addCheck}><Plus size={15}/>Add check</button>}
  </div>;
}

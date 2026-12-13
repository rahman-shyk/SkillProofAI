export default function StatusTabs({ tabs, value, onChange }) {
  function handleKeyDown(event) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')];
    const index = buttons.indexOf(event.currentTarget);
    const nextIndex = event.key === "Home" ? 0
      : event.key === "End" ? buttons.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[nextIndex]?.focus();
    onChange(tabs[nextIndex].key);
  }

  return <div role="tablist" aria-label="Filter by status" className="ui-tabs">
    {tabs.map(tab => <button
      key={tab.key}
      type="button"
      role="tab"
      aria-selected={value === tab.key}
      tabIndex={value === tab.key ? 0 : -1}
      className="ui-tab"
      onClick={() => onChange(tab.key)}
      onKeyDown={handleKeyDown}
    >
      {tab.label} <span className="ui-badge">{tab.count ?? "—"}</span>
    </button>)}
  </div>;
}

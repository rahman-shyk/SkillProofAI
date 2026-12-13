export default function EmptyState({ icon: Icon, title, description, action }) {
  return <div className="ui-empty">
    {Icon && <span className="ui-empty-icon"><Icon size={24} aria-hidden="true"/></span>}
    <h3>{title}</h3>
    <p>{description}</p>
    {action && <button className="primary-button" type="button" onClick={action.onClick}>
      {action.icon && <action.icon size={16} aria-hidden="true"/>}
      {action.label}
    </button>}
  </div>;
}

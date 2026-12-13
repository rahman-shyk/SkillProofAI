export default function PageHeader({ eyebrow, title, description, actions }) {
  return <header className="d-head ui-page-header">
    <div>
      {eyebrow && <small>{eyebrow}</small>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
    {actions && <div className="ui-page-header-actions">{actions}</div>}
  </header>;
}

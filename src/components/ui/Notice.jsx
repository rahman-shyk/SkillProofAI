export default function Notice({ icon: Icon, children }) {
  return <div className="ui-note">
    {Icon && <Icon size={16} aria-hidden="true"/>}
    {children}
  </div>;
}

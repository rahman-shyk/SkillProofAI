import { Search } from "lucide-react";

export default function SearchInput({ value, onChange, placeholder = "Search…" }) {
  return <div className="ui-search">
    <Search size={17} aria-hidden="true"/>
    <input
      type="search"
      aria-label={placeholder}
      value={value}
      onChange={event => onChange(event.target.value)}
      placeholder={placeholder}
    />
  </div>;
}

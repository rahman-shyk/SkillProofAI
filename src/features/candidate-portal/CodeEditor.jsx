import { useEffect, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";

export default function CodeEditor({ value, language, onChange, onBlur, ariaLabel, disabled = false }) {
  const [languageState, setLanguageState] = useState({ language: null, extensions: [], error: "" });
  const currentLanguageState = languageState.language === language ? languageState : null;
  const extensions = currentLanguageState?.extensions || [];
  const error = currentLanguageState?.error || "";

  useEffect(() => {
    let active = true;
    async function loadLanguage() {
      try {
        let extension;
        if (language === "sql") {
          extension = (await import("@codemirror/lang-sql")).sql();
        } else if (language === "html") {
          extension = (await import("@codemirror/lang-html")).html();
        } else if (language === "css") {
          extension = (await import("@codemirror/lang-css")).css();
        } else {
          extension = (await import("@codemirror/lang-javascript")).javascript({
            jsx: language === "jsx",
            typescript: language === "typescript" || language === "tsx",
          });
        }
        if (active) setLanguageState({ language, extensions: [extension], error: "" });
      } catch (loadError) {
        if (active) setLanguageState({
          language,
          extensions: [],
          error: loadError.message || "Could not load the code editor language tools.",
        });
      }
    }
    void loadLanguage();
    return () => { active = false; };
  }, [language]);

  if (error) return <div className="d-banner error" role="alert">{error}</div>;
  return <div className="portal-code-editor" onBlur={onBlur}>
    <CodeMirror value={value || ""} height="360px" extensions={extensions} onChange={onChange}
      basicSetup={{ lineNumbers: true, foldGutter: true, autocompletion: true }}
      aria-label={ariaLabel} readOnly={disabled}/>
  </div>;
}

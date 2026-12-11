import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { DashboardContext } from "./dashboardContext";
import { demoDashboard, fetchDashboard } from "./dashboardApi";


/**
 * mode: "loading" | "demo" (signed out) | "candidate" | "no-org" | "live"
 * One provider so the dashboard and the sidebar share a single fetch.
 */
export function DashboardProvider({ children }) {
  const { session, org, profile, loading: authLoading } = useAuth();
  const orgId = org?.id ?? null;

  let mode = "live";
  if (authLoading) mode = "loading";
  else if (!supabase || !session) mode = "demo";
  else if (profile?.account_type === "candidate") mode = "candidate";
  else if (!orgId) mode = "no-org";

  const [state, setState] = useState({ orgId: null, data: null, error: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (mode !== "live") return;
    let stale = false;
    fetchDashboard(supabase, orgId)
      .then(data => { if (!stale) setState({ orgId, data, error: null }); })
      .catch(error => { if (!stale) setState({ orgId, data: null, error: error.message || String(error) }); });
    return () => { stale = true; };
  }, [mode, orgId, tick]);

  // Refresh when the tab becomes visible again (cheap, keeps numbers current).
  useEffect(() => {
    if (mode !== "live") return;
    const onVisible = () => { if (document.visibilityState === "visible") setTick(n => n + 1); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [mode]);

  const demo = useMemo(() => (mode === "demo" ? demoDashboard() : null), [mode]);
  const settled = state.orgId === orgId;
  const value = {
    mode,
    loading: mode === "loading" || (mode === "live" && !settled),
    error: mode === "live" && settled ? state.error : null,
    data: mode === "demo" ? demo : mode === "live" && settled ? state.data : null,
    refresh: () => setTick(n => n + 1),
  };
  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}
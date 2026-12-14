import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { AuthContext } from "./authContext";

const EMPTY = { userId: null, profile: null, org: null, role: null };

function slugify(name) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return base.length >= 3 ? base : `${base || "company"}-co`;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(supabase ? undefined : null); // undefined = still checking
  const [account, setAccount] = useState(EMPTY);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id ?? null;

  // Load profile + first organization once we know who is signed in.
  useEffect(() => {
    if (!supabase || !userId) return;
    let stale = false;
    (async () => {
      const [profile, membership] = await Promise.all([
        supabase.from("profiles").select("full_name, email, account_type").eq("id", userId).maybeSingle(),
        supabase.from("organization_members").select("role, organizations(id, name, slug)")
          .eq("profile_id", userId).order("joined_at").limit(1),
      ]);
      if (stale) return;
      const row = membership.data?.[0];
      setAccount({ userId, profile: profile.data, org: row?.organizations ?? null, role: row?.role ?? null });
    })();
    return () => { stale = true; };
  }, [userId, reload]);

  const current = account.userId === userId ? account : EMPTY;
  const loading = Boolean(supabase) && (session === undefined || (userId !== null && account.userId !== userId));

  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  // Returns true when the user must confirm their email before signing in.
  const signUp = useCallback(async ({ email, password, fullName }) => {
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { data: { account_type: "company_user", full_name: fullName } },
    });
    if (error) throw error;
    return !data.session;
  }, []);

  const signOut = useCallback(() => supabase.auth.signOut(), []);
  const refreshAccount = useCallback(() => setReload(value => value + 1), []);

  const createOrganization = useCallback(async name => {
    const base = slugify(name);
    for (let attempt = 0; attempt < 3; attempt++) {
      const slug = attempt ? `${base}-${Math.random().toString(36).slice(2, 6)}` : base;
      const { error } = await supabase.rpc("create_organization", { p_name: name.trim(), p_slug: slug });
      if (!error) { setReload(n => n + 1); return; }
      if (error.code !== "23505") throw error;             // anything but "slug already taken"
    }
    throw new Error("That company address is taken. Try a slightly different name.");
  }, []);

  const value = useMemo(() => ({
    configured: Boolean(supabase), session, loading, profile: current.profile, org: current.org, role: current.role,
    signIn, signUp, signOut, createOrganization, refreshAccount,
  }), [session, loading, current.profile, current.org, current.role, signIn, signUp, signOut, createOrganization, refreshAccount]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
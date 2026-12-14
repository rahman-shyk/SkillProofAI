import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { getNotificationTarget, listNotifications, setAllNotificationsRead, setNotificationRead } from "./notificationsApi";

export default function useNotifications(userId, onNewNotification) {
  const [state, setState] = useState({ userId: null, notifications: [], loading: true, error: "" });
  const callbackRef = useRef(onNewNotification);

  const refresh = useCallback(async () => {
    if (!supabase || !userId) {
      return;
    }
    try {
      const notifications = await listNotifications(supabase, userId);
      setState({ userId, notifications, loading: false, error: "" });
    } catch (issue) {
      setState(current => ({
        userId,
        notifications: current.userId === userId ? current.notifications : [],
        loading: false,
        error: issue.message || "Unable to load notifications.",
      }));
    }
  }, [userId]);

  useEffect(() => {
    callbackRef.current = onNewNotification;
  }, [onNewNotification]);

  useEffect(() => {
    refresh();
    if (!supabase || !userId) return undefined;
    const channel = supabase.channel("notifications")
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `recipient_id=eq.${userId}`,
      }, payload => {
        const incoming = payload.new;
        setState(current => ({
          userId,
          notifications: [incoming, ...(current.userId === userId ? current.notifications : []).filter(row => row.id !== incoming.id)].slice(0, 30),
          loading: false,
          error: "",
        }));
        callbackRef.current?.(incoming);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [refresh, userId]);

  const markRead = useCallback(async id => {
    if (!supabase || !userId) return;
    const readAt = new Date().toISOString();
    setState(current => ({
      ...current,
      notifications: current.userId === userId
        ? current.notifications.map(item => item.id === id ? { ...item, read_at: readAt } : item)
        : current.notifications,
    }));
    try {
      await setNotificationRead(supabase, userId, id);
    } catch (issue) {
      setState(current => ({ ...current, error: issue.message || "Unable to update notification." }));
      await refresh();
    }
  }, [userId, refresh]);

  const markAllRead = useCallback(async () => {
    if (!supabase || !userId) return;
    const readAt = new Date().toISOString();
    setState(current => ({
      ...current,
      notifications: current.userId === userId
        ? current.notifications.map(item => item.read_at ? item : { ...item, read_at: readAt })
        : current.notifications,
    }));
    try {
      await setAllNotificationsRead(supabase, userId);
    } catch (issue) {
      setState(current => ({ ...current, error: issue.message || "Unable to update notifications." }));
      await refresh();
    }
  }, [userId, refresh]);

  const resolveTarget = useCallback(item => getNotificationTarget(supabase, item), []);
  const notifications = state.userId === userId ? state.notifications : [];
  return {
    notifications,
    unreadCount: notifications.filter(item => !item.read_at).length,
    loading: Boolean(userId) && (state.userId !== userId || state.loading),
    error: state.userId === userId ? state.error : "",
    refresh,
    markRead,
    markAllRead,
    resolveTarget,
  };
}

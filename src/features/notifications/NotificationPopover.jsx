import { useNavigate } from "react-router-dom";
import { notificationLabel } from "./notificationsApi";

function relativeTime(value) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days} day${days === 1 ? "" : "s"} ago` : new Date(value).toLocaleDateString();
}

export default function NotificationPopover({ open, onClose, toast, notifications, unreadCount, loading, error, markRead, markAllRead, resolveTarget }) {
  const navigate = useNavigate();

  async function openNotification(item) {
    if (!item.read_at) await markRead(item.id);
    try {
      const path = await resolveTarget(item);
      if (path) navigate(path);
    } catch (issue) {
      toast(issue.message || "Unable to open this notification.");
    }
    onClose();
  }

  if (!open) return null;

  return <div className="popover notifications" role="dialog" aria-label="Notifications">
    <div className="popover-heading"><strong>Notifications {unreadCount > 0 && <span className="notification-count">{unreadCount}</span>}</strong>
      <button disabled={unreadCount === 0} onClick={markAllRead}>Mark all as read</button></div>
    {error && <div className="notification-error" role="alert">{error}</div>}
    {loading ? <div className="notification-empty">Loading notifications…</div> : notifications.length === 0 ? <div className="notification-empty">You’re all caught up.</div> :
      notifications.map(item => <button className={`notice ${!item.read_at ? "unread" : ""}`} key={item.id} onClick={() => openNotification(item)}>
        <span className="notice-dot" aria-hidden="true"/><div><strong>{item.title || notificationLabel(item.type)}</strong>
          <small>{relativeTime(item.created_at)}</small></div>
      </button>)}
  </div>;
}

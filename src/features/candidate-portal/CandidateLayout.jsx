import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Bell, LogOut, Sparkles } from "lucide-react";
import { useAuth } from "../auth/authContext";
import ConsentGate from "../auth/ConsentGate";
import RequireAuth from "../auth/RequireAuth";
import AssessmentIntroPage from "./AssessmentIntroPage";
import AssessmentRunnerPage from "./AssessmentRunnerPage";
import CandidateHomePage from "./CandidateHomePage";
import ResultsPage from "./ResultsPage";
import SubmittedPage from "./SubmittedPage";
import { supabase } from "../../lib/supabase";
import { getUnreadFeedbackCount, markFeedbackNotificationsRead } from "./portalApi";

function CandidatePortal() {
  const { profile, signOut } = useAuth();
  const location = useLocation();
  const [accountError, setAccountError] = useState("");
  const [notificationError, setNotificationError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [unreadFeedback, setUnreadFeedback] = useState(0);

  useEffect(() => {
    let active = true;
    const updateFeedbackNotifications = async () => {
      if (location.pathname === "/candidate/results") {
        await markFeedbackNotificationsRead(supabase);
        if (active) {
          setNotificationError("");
          setUnreadFeedback(0);
        }
      } else {
        const count = await getUnreadFeedbackCount(supabase);
        if (active) {
          setNotificationError("");
          setUnreadFeedback(count);
        }
      }
    };
    updateFeedbackNotifications().catch(error => {
      if (active) setNotificationError(error.message || "Could not update feedback notifications.");
    });
    return () => { active = false; };
  }, [location.pathname, profile?.id]);

  async function handleSignOut() {
    setSigningOut(true);
    setAccountError("");
    try {
      await signOut();
    } catch (error) {
      setAccountError(error.message || "Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return <div className="candidate-portal">
    <header className="candidate-portal-header">
      <Link className="portal-brand" to="/candidate" aria-label="SkillProof AI candidate portal">
        <span className="portal-brand-mark"><Sparkles size={17}/></span><strong>SkillProof <span>AI</span></strong>
      </Link>
      <nav aria-label="Candidate navigation">
        <NavLink to="/candidate" end>Assessments</NavLink>
        <NavLink to="/candidate/results">Results</NavLink>
      </nav>
      <Link className="portal-feedback-bell" to="/candidate/results"
        aria-label={`Feedback results${unreadFeedback ? `, ${unreadFeedback} unread` : ""}`}>
        <Bell size={18}/>{unreadFeedback > 0 && <span>{unreadFeedback > 9 ? "9+" : unreadFeedback}</span>}
      </Link>
      <details className="portal-account-menu">
        <summary>{profile?.full_name || "Your account"}</summary>
        <div className="portal-account-popover">
          <span>{profile?.email}</span>
          <button type="button" disabled={signingOut} onClick={handleSignOut}>
            <LogOut size={15}/>{signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </details>
    </header>
    {accountError && <div className="d-banner error portal-account-error" role="alert">{accountError}</div>}
    {notificationError && <div className="d-banner error portal-account-error" role="alert">{notificationError}</div>}
    <main className="candidate-portal-main">
      <Routes>
        <Route index element={<CandidateHomePage/>}/>
        <Route path="assessments/:invitationId" element={<AssessmentIntroPage/>}/>
        <Route path="take/:submissionId" element={<AssessmentRunnerPage/>}/>
        <Route path="submitted/:submissionId" element={<SubmittedPage/>}/>
        <Route path="results" element={<ResultsPage/>}/>
        <Route path="*" element={<CandidateHomePage/>}/>
      </Routes>
    </main>
  </div>;
}

export default function CandidateLayout() {
  return <RequireAuth accountType="candidate">
    <ConsentGate><CandidatePortal/></ConsentGate>
  </RequireAuth>;
}

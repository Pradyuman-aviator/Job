import { getAuthBootstrapStatus, hasAuthenticatedSession } from "@client/api";
import { useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import { type Location, Navigate, Route, Routes } from "react-router-dom";
import { AppModeContext } from "@/client/components/layout";
import { buildSignInPath } from "@/client/lib/auth-navigation";
import "./agent.css";
import { OpeningPage } from "./OpeningPage";
import { OpeningsPage } from "./OpeningsPage";
import {
  ApplicationsPage,
  CoachPage,
  InboxPage,
  PeoplePage,
  SourcesPage,
} from "./OtherPages";
import { ProofPage } from "./ProofPage";
import { Shell } from "./parts";
import { QuestionsPage } from "./QuestionsPage";
import { ReferralPage, ReferralsPage } from "./Referrals";
import { TodayPage } from "./TodayPage";

/**
 * `location` is the address this screen was opened for. While a page fades out
 * the browser is already at the next address; reading that one here would send
 * the person straight back to Today.
 */
export function AgentRoutes({ location }: { location: Location }) {
  const { appMode, isPending } = useContext(AppModeContext);
  if (isPending) return null;
  if (appMode === "hosted") return <Navigate to="/jobs/ready" replace />;
  if (!hasAuthenticatedSession())
    return <AskSignIn next={`${location.pathname}${location.search}`} />;
  return (
    <Shell>
      <Routes location={location}>
        <Route path="/" element={<TodayPage />} />
        <Route path="/openings" element={<OpeningsPage />} />
        <Route path="/openings/:id" element={<OpeningPage />} />
        <Route path="/questions" element={<QuestionsPage />} />
        <Route path="/applications" element={<ApplicationsPage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/proof" element={<ProofPage />} />
        <Route path="/referrals" element={<ReferralsPage />} />
        <Route path="/referrals/:id" element={<ReferralPage />} />
        <Route path="/people" element={<PeoplePage />} />
        <Route path="/coach" element={<CoachPage />} />
        <Route path="/sources" element={<SourcesPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}

/** A first visit goes straight to account setup, without a flash of sign-in. */
function AskSignIn({ next }: { next: string }) {
  const { data, isPending } = useQuery({
    queryKey: ["agent-first-visit"],
    queryFn: getAuthBootstrapStatus,
    retry: false,
  });
  if (isPending) return null;
  return (
    <Navigate
      to={data?.setupRequired ? "/onboarding" : buildSignInPath(next)}
      replace
    />
  );
}

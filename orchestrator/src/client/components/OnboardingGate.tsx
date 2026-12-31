import type React from "react";
import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { getAuthBootstrapStatus } from "@/client/api";

export const OnboardingGate: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);

  useEffect(() => {
    const handleOffline = () => {
      navigate("/offline", { replace: true });
    };
    window.addEventListener("offline", handleOffline);
    return () => window.removeEventListener("offline", handleOffline);
  }, [navigate]);

  useEffect(() => {
    if (
      location.pathname === "/sign-in" ||
      location.pathname === "/offline" ||
      location.pathname.startsWith("/sso/callback/")
    ) {
      setSetupRequired(null);
      return;
    }

    let cancelled = false;
    setSetupRequired(null);

    void (async () => {
      try {
        const bootstrap = await getAuthBootstrapStatus();
        if (!cancelled) setSetupRequired(bootstrap.setupRequired);
      } catch {
        // Unknown is not the same as done, so leave the setup page alone.
        if (!cancelled && location.pathname !== "/onboarding")
          setSetupRequired(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  if (location.pathname === "/onboarding" && !navigator.onLine) {
    return <Navigate to="/offline" replace />;
  }

  // With an account there is nothing left to set up here.
  if (location.pathname === "/onboarding" && setupRequired === false) {
    return <Navigate to="/" replace />;
  }

  if (
    location.pathname === "/onboarding" ||
    location.pathname === "/sign-in" ||
    location.pathname === "/offline" ||
    location.pathname.startsWith("/sso/callback/")
  ) {
    return null;
  }

  if (setupRequired === null) {
    return null;
  }

  if (setupRequired) {
    return <Navigate to="/onboarding" replace />;
  }

  // The agent works without a model or a JobOps resume, and Settings is where
  // those are added.
  if (
    isAgentPath(location.pathname) ||
    /^\/(?:settings|tracking-inbox)(?:\/|$)/.test(location.pathname)
  )
    return null;

  return <OnboardingRedirect pathname={location.pathname} />;
};

const OnboardingRedirect: React.FC<{ pathname: string }> = ({ pathname }) => {
  const { error } = useSettings();
  const { checking, complete, nextRequirementId } = useOnboardingStatus();

  if (error) {
    if (!navigator.onLine) {
      return <Navigate to="/offline" replace />;
    }
    return <Navigate to="/onboarding" replace />;
  }

  if (checking || complete) {
    return null;
  }

  if (
    nextRequirementId === "resume" &&
    (pathname === "/design-resume" || pathname.startsWith("/design-resume/"))
  ) {
    return null;
  }

  return <Navigate to="/onboarding" replace />;
};

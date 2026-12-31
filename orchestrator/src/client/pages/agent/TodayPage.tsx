import type { AgentRules, TodayBrief } from "@shared/agent-types";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { send, useAct, useAgent } from "./api";
import { ago, Empty, Head, Loading, OpeningCard, plural, until } from "./parts";

/** Counts minutes spent with this page in front of you, for the result page. */
function useReviewTimer(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let moved = true;
    const mark = () => {
      moved = true;
    };
    const events = ["pointermove", "keydown", "scroll"] as const;
    for (const name of events)
      window.addEventListener(name, mark, { passive: true });
    const timer = window.setInterval(() => {
      if (moved && !document.hidden)
        void send("POST", "/review-minute").catch(() => undefined);
      moved = false;
    }, 60_000);
    return () => {
      window.clearInterval(timer);
      for (const name of events) window.removeEventListener(name, mark);
    };
  }, [active]);
}

function Setup({ brief }: { brief: TodayBrief }) {
  const steps = [
    {
      done: brief.setup.proof > 0,
      title: "Add your resume",
      detail: "Approve the lines that are true. Only those count as proof.",
      to: "/proof",
    },

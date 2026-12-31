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

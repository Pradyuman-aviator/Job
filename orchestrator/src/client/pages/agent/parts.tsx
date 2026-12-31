import type {
  CheckState,
  EvaluatedOpening,
  FitBand,
  TodayBrief,
} from "@shared/agent-types";
import { type ReactNode, useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { send, useAct, useAgent } from "./api";

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

export function day(value: string | null): string {
  if (!value) return "Not stated";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year:
      new Date(value).getFullYear() === new Date().getFullYear()
        ? undefined
        : "numeric",
  });

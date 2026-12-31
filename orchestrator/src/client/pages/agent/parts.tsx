import type {
  CheckState,
  EvaluatedOpening,
  FitBand,
  TodayBrief,
} from "@shared/agent-types";
import { type ReactNode, useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { send, useAct, useAgent } from "./api";


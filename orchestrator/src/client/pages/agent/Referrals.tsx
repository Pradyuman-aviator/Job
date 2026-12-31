import type {
  ClaimFinding,
  ReferralRow,
  Referrals,
  Referrer,
  ReferrerSearch,
} from "@shared/agent-types";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { copy, send, useAct, useAgent } from "./api";
import { ago, day, Empty, Head, Loading, plural } from "./parts";


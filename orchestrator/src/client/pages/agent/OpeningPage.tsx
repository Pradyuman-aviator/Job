import type {
  Contact,
  EvaluatedOpening,
  Packet,
  Submission,
} from "@shared/agent-types";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { send, useAct, useAgent } from "./api";
import {
  ago,
  Decide,
  day,
  Head,
  Loading,
  plural,
  STATE,
  TitleBlock,
} from "./parts";

type Detail = {
  evaluated: EvaluatedOpening;
  description: string;
  contacts: Contact[];
  submission: Submission | null;
};


import { useContext } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppModeContext } from "@/client/components/layout";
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
import { TodayPage } from "./TodayPage";


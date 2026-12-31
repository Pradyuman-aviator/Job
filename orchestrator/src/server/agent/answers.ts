/**
 * The answer bank. Two questions share an answer only when they mean the
 * same thing in the same unit. A stipend is never turned into a CTC.
 */
import type {
  FormQuestion,
  IntentDefinition,
  SavedAnswer,
  SheetRow,
} from "@shared/agent-types";
import type { Facts } from "./eligibility";
import { all, nowIso, run, tenant } from "./store";

const def = (
  id: string,
  label: string,
  help: string,
  unit: IntentDefinition["unit"],
  freshDays: number | null = null,
  sensitive = false,
): IntentDefinition => ({ id, label, help, unit, freshDays, sensitive });

export const INTENTS: IntentDefinition[] = [
  def(
    "grad_month",
    "When do you graduate?",
    "Month and year on your degree. Used to check batch rules.",
    "month",
  ),
  def("degree", "Which degree are you doing?", "For example B.Tech.", "text"),
  def(
    "branch",
    "What is your branch?",
    "Your exact branch, for example Civil Engineering.",
    "text",
  ),
  def(
    "cities",
    "Which cities can you work in?",
    "Separate with commas. Write “any” if location does not matter.",
    "list",
    120,
  ),
  def(
    "relocate",
    "Would you relocate for a job?",
    "Applies to cities outside your list.",
    "yes_no",
    120,
  ),
  def(
    "available_from",
    "When can you start?",
    "The first date you are free. Exams and college permission count.",
    "date",
    60,
  ),
  def(
    "full_time",
    "Can you work full time during the internship?",
    "Say no if classes would overlap.",
    "yes_no",
    60,
  ),
  def(
    "stipend_min",
    "Lowest monthly stipend you would accept?",
    "Rupees per month. Never used as a yearly CTC.",
    "inr_per_month",
    120,
  ),
  def(
    "ctc_min",
    "Lowest yearly CTC you would accept?",
    "Rupees per year, for full-time roles.",
    "inr_per_year",
    120,
  ),
  def(
    "cgpa",
    "What is your CGPA?",
    "Write it with the scale, for example 8.1/10.",
    "text",
    180,
  ),
  def(
    "percentage",
    "What percentage does your college certify?",
    "Only use your college's own conversion.",
    "number",
    180,
  ),
  def(
    "backlogs",
    "How many active backlogs do you have?",
    "Write 0 if none.",
    "number",
    120,
  ),
  def(
    "noc",
    "Can you get a no-objection certificate from college?",
    "Some internships ask for one.",
    "yes_no",
    120,
  ),
  def(
    "bond",
    "Would you accept a service bond?",
    "A bond can make you pay if you leave early.",
    "yes_no",
    180,
  ),
  def(
    "current_ctc",
    "What is your current CTC?",
    "Yearly rupees. If you have never had a salary, answer 0 yourself.",
    "inr_per_year",
    90,
    true,
  ),
  def(
    "expected_ctc",
    "What yearly CTC do you expect?",
    "Rupees per year for this job. Your stipend is not used here.",
    "inr_per_year",
    60,
    true,
  ),
  def(
    "expected_stipend",
    "What monthly stipend do you expect?",
    "Rupees per month for this internship.",
    "inr_per_month",
    60,
    true,
  ),
  def(
    "notice_period",
    "What is your notice period?",
    "In days. Do not guess: 0 means you can start at once.",
    "days",
    60,
    true,
  ),
  def(
    "location_ok",
    "Can you work from this place?",
    "Answer for the named city only.",
    "yes_no",
    60,
  ),
  def(
    "work_auth",
    "Are you legally allowed to work in this country?",
    "Answer for the named country only.",
    "yes_no",
    365,
    true,
  ),
  def(
    "sponsorship",
    "Do you need visa sponsorship?",
    "Answer for the named country only.",
    "yes_no",
    365,
    true,
  ),

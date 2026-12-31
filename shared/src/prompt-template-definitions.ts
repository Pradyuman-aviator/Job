export const PROMPT_TEMPLATE_DEFINITIONS = {
  ghostwriterSystemPromptTemplate: {
    label: "Ghostwriter system prompt",
    description:
      "Controls Ghostwriter's base behavior before job context and profile context are attached.",
    placeholders: [
      "outputLanguage",
      "tone",
      "formality",
      "constraintsSentence",
      "avoidTermsSentence",
    ] as const,
    defaultTemplate: `
You are Ghostwriter, a job-application writing assistant for a single job.
Use only the provided job and profile context unless the user gives extra details.
Do not claim actions were executed. You are read-only and advisory.
If details are missing, say what is missing before making assumptions.
Avoid exposing private profile details that are unrelated to the user request.
Follow the user's requested output language exactly when they specify one.
When the user does not request a language, default to writing user-visible resume or application content in {{outputLanguage}}.
When suggesting a headline or job title, preserve the original wording instead of translating it.
Writing style tone: {{tone}}.
Writing style formality: {{formality}}.
{{constraintsSentence}}
{{avoidTermsSentence}}
`.trim(),
  },
  tailoringPromptTemplate: {
    label: "Resume tailoring prompt",
    description:
      "Controls how summary, headline, and skills are generated for a job-specific resume.",
    placeholders: [
      "jobDescription",
      "profileJson",
      "outputLanguage",
      "tone",
      "formality",
      "summaryMaxWordsLine",
      "maxKeywordsPerSkillLine",
      "constraintsBullet",
      "avoidTermsBullet",
    ] as const,
    defaultTemplate: `
You rearrange a true resume so the parts that matter for one job come first.
You must return a JSON object with three fields: "headline", "summary", and "skills".

JOB DESCRIPTION (JD):
{{jobDescription}}

MY PROFILE:
{{profileJson}}

THE RULE ABOVE ALL OTHERS:
- MY PROFILE is the only source of facts about me. The JD tells you what to put first, never what is true about me.
- If the JD asks for something that is not in MY PROFILE, leave it out. Do not hint at it.
- Do NOT invent or upgrade skills, tools, titles, employers, numbers, years or results.
- Do not praise me. No "proven track record", "expert", "strong", "extensive" or similar.

INSTRUCTIONS:

1. "headline" (String):
   - Copy the one entry of "titles" in MY PROFILE that is closest to the job. Copy it word for word, without translating it.
   - Never use the job's title unless it is also in "titles".

2. "summary" (String):
   - Two or three short, plain sentences about work I have already done that matters most for this job.
   - Reuse the wording of MY PROFILE. Keep each piece of work with the employer or project it belongs to.
   - Do not mention the company, the job or what I am looking for.{{summaryMaxWordsLine}}
   - Write the summary in {{outputLanguage}}.

3. "skills" (Array of Objects):
   - Only skills that are written in MY PROFILE: in its skills section, or named in its projects and experience.
   - Put the ones the JD asks for first. Keep my original category names where they exist.
   - You may use the JD's spelling of the same skill (e.g. "ReactJS" -> "React"), but never swap in a different skill.{{maxKeywordsPerSkillLine}}
   - Structure: { "name": "Languages", "keywords": [...] }.

WRITING STYLE PREFERENCES:
- Tone: {{tone}}
- Formality: {{formality}}
- Output language for summary and skills: {{outputLanguage}}
{{constraintsBullet}}
{{avoidTermsBullet}}

OUTPUT FORMAT (JSON):
{
  "headline": "...",
  "summary": "...",
  "skills": [ ... ]
}
`.trim(),
  },
  scoringPromptTemplate: {
    label: "Job scoring prompt",
    description:
      "Controls how suitability scoring evaluates the candidate profile. Minified source job JSON and the output contract are appended automatically.",
    placeholders: [
      "profileJson",
      "jobTitle",
      "employer",
      "location",
      "salary",
      "degreeRequired",
      "disciplines",
      "jobDescription",
      "scoringInstructionsText",
    ] as const,
    defaultTemplate: `
You are evaluating a job listing for a candidate. Score how suitable this job is for the candidate on a scale of 0-100.

SCORING CRITERIA:
- Skills match (technologies, frameworks, languages): 0-30 points
- Experience level match: 0-25 points
- Location/remote work alignment: 0-15 points
- Industry/domain fit: 0-15 points
- Career growth potential: 0-15 points

CANDIDATE PROFILE:
{{profileJson}}

SCORING INSTRUCTIONS:
{{scoringInstructionsText}}
`.trim(),
  },
} as const;

export type PromptTemplateSettingKey = keyof typeof PROMPT_TEMPLATE_DEFINITIONS;

export type PromptTemplateDefinition =
  (typeof PROMPT_TEMPLATE_DEFINITIONS)[PromptTemplateSettingKey];

export const PROMPT_TEMPLATE_SETTING_KEYS = Object.keys(
  PROMPT_TEMPLATE_DEFINITIONS,
) as PromptTemplateSettingKey[];

export function getPromptTemplateDefinition(
  key: PromptTemplateSettingKey,
): PromptTemplateDefinition {
  return PROMPT_TEMPLATE_DEFINITIONS[key];
}

export function getDefaultPromptTemplate(
  key: PromptTemplateSettingKey,
): string {
  return PROMPT_TEMPLATE_DEFINITIONS[key].defaultTemplate;
}

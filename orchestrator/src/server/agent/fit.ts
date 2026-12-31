/** Role fit from verified work. No model is involved and no odds are claimed. */
import type {
  FitBand,
  ProofItem,
  RoleFamily,
  RoleFit,
} from "@shared/agent-types";
import { readLevel, readYears } from "./eligibility";
import { normalizeTitle } from "./text";

/** name: pattern. Patterns are matched against the posting and your proof. */
export const SKILLS: Record<string, RegExp> = {
  Python: /\bpython\b/i,
  Java: /\bjava\b(?!\s*script)/i,
  JavaScript: /\bjava\s?script\b|\bES6\b/i,
  TypeScript: /\btype\s?script\b/i,
  "C++": /(?<![\w+])c\+\+/i,
  "C#": /(?<!\w)c#|\.net\b/i,
  Go: /\bgolang\b|\bGo\b(?=\s*(?:[,/)]|or\b|and\b|backend|services|programming|\())|[,/(]\s*Go\b/,
  Rust: /\brust\b(?!ed|y)/i,
  Ruby: /\bruby\b/i,
  Kotlin: /\bkotlin\b/i,
  Swift: /\bswift(?:ui)?\b/i,
  Scala: /\bscala\b/i,
  PHP: /\bphp\b/i,
  SQL: /\bsql\b|\bpostgres\w*|\bmysql\b/i,
  React: /\breact(?:\.?js)?\b(?!\s+native)/i,
  "React Native": /\breact native\b/i,
  "Next.js": /\bnext\.?js\b/i,
  "Node.js": /\bnode\.?js\b|\bexpress\.?js\b/i,
  Angular: /\bangular\b/i,
  "Vue.js": /\bvue(?:\.?js)?\b/i,
  "HTML and CSS": /\bhtml5?\b|\bcss3?\b/i,
  "Spring Boot": /\bspring(?:\s?boot)?\b(?!\s*20\d\d)/i,
  Django: /\bdjango\b/i,
  FastAPI: /\bfast\s?api\b/i,
  "REST APIs":
    /\brest(?:ful)?\b[\s-]*(?:apis?|services?)|\bapi (?:design|development)\b|\bbackend apis?\b/i,
  GraphQL: /\bgraphql\b/i,
  gRPC: /\bgrpc\b/i,
  PostgreSQL: /\bpostgres(?:ql)?\b/i,
  MongoDB: /\bmongo\s?db\b/i,
  Redis: /\bredis\b/i,
  Kafka: /\bkafka\b/i,
  Elasticsearch: /\belastic\s?search\b/i,
  ClickHouse: /\bclickhouse\b/i,
  Docker: /\bdocker\b|\bcontaineri[sz]\w+/i,
  Kubernetes: /\bkubernetes\b|\bk8s\b/i,
  Terraform: /\bterraform\b/i,
  AWS: /\baws\b|\bamazon web services\b/i,
  "Google Cloud": /\bgcp\b|\bgoogle cloud\b/i,
  Azure: /\bazure\b/i,
  Linux: /\blinux\b|\bunix\b/i,
  "CI/CD":
    /\bci\s?\/\s?cd\b|\bgithub actions\b|\bjenkins\b|\bcontinuous integration\b/i,
  Git: /\bgit\b|\bgithub\b|\bgitlab\b/i,
  Testing:
    /\bunit test\w*|\bpytest\b|\bjunit\b|\btest automation\b|\bautomated test\w*|\bregression tests?\b/i,
  PyTorch: /\bpytorch\b/i,
  TensorFlow: /\btensorflow\b/i,
  "Machine learning":
    /\bmachine learning\b|\bdeep learning\b|\bml models?\b|\bscikit/i,
  LLMs: /\bllms?\b|\blarge language models?\b|\bgenerative ai\b|\bgen\s?ai\b/i,
  "AI agents": /\bai agents?\b|\bagentic\b|\bmulti[- ]agent\b/i,
  "Speech and audio":
    /\bspeech\b|\basr\b|\btext[- ]to[- ]speech\b|\btts\b|\baudio (?:ml|model|processing)/i,
  "Computer vision": /\bcomputer vision\b|\bopencv\b/i,
  NLP: /\bnlp\b|\bnatural language processing\b/i,
  Pandas: /\bpandas\b|\bnumpy\b/i,
  Spark: /\bspark\b|\bdatabricks\b/i,
  "Data pipelines": /\bdata pipelines?\b|\betl\b|\bairflow\b|\bdbt\b/i,
  "Distributed systems": /\bdistributed systems?\b|\bmicroservices?\b/i,
  "Data structures": /\bdata structures?\b|\balgorithms?\b/i,
  "Object-oriented design": /\bobject[- ]oriented\b|\boops?\b(?= )/i,
  Observability:
    /\bobservability\b|\bopentelemetry\b|\bprometheus\b|\bgrafana\b|\blatency\b/i,
  "Open source": /\bopen[- ]source\b/i,
  "Static analysis":
    /\bstatic analysis\b|\babstract syntax\b|\bast\b|\bcompilers?\b/i,
  Security:
    /\b(?:application|cloud|network|information|cyber) ?security\b|\bpenetration test\w*/i,
  GIS: /\bgis\b|\bgeospatial\b|\bqgis\b/i,
};

/** Fields your verified work points at, and the roles they open up. */
export const DOMAINS: Record<
  string,
  { proof: RegExp; posting: RegExp; roles: string[] }
> = {
  "Developer tools and testing": {
    proof:
      /\bpytest|test[- ]impact|\bAST\b|github action|\bcli\b|flaky|developer tool/i,
    posting:
      /\bdeveloper (?:tools?|experience|productivity|platform)\b|\btest (?:infrastructure|automation|platform)\b|\bcode (?:quality|analysis|review)\b|\bsdk\b/i,
    roles: [
      "developer experience engineer",
      "SDET",
      "test infrastructure",
      "developer advocate",
    ],
  },
  "Kubernetes and cloud native": {
    proof: /\bkubernetes|headlamp|kubeflow|k8s/i,
    posting:
      /\bkubernetes\b|\bcloud[- ]native\b|\bcncf\b|\bplatform engineering\b/i,
    roles: [
      "platform engineer",
      "cloud native",
      "site reliability",
      "solutions engineer Kubernetes",
    ],
  },
  "Speech and audio AI": {
    proof: /\bstutter|wavlm|speech|audio|asr\b/i,
    posting:
      /\bspeech\b|\bvoice (?:ai|agent|model)s?\b|\baudio\b|\btts\b|\basr\b/i,
    roles: [
      "speech engineer",
      "voice AI",
      "audio ML intern",
      "conversational AI",
    ],
  },
  "Health and genomics software": {
    proof: /\bcbioportal|genom|cancer|clinic/i,
    posting:
      /\bgenomic\w*|\bbioinformatics\b|\bclinical data\b|\bhealth ?(?:care|tech)\b|\blife sciences\b/i,
    roles: [
      "bioinformatics software",
      "research software engineer",
      "clinical data engineer",
    ],
  },
  "Simulation and robotics": {
    proof: /\bmujoco|robot|physics engine|simulat/i,
    posting: /\brobot\w*\b|\bsimulat\w+\b|\bphysics\b|\bautonom\w+\b/i,
    roles: [
      "simulation engineer",
      "robotics software intern",
      "computational engineer",
    ],
  },
  "Built environment software": {
    proof: /\bcivil engineering|structural|vibration|gis\b/i,
    posting:
      /\bconstruction (?:tech|software)\b|\bbim\b|\bgeospatial\b|\bstructural (?:analysis|engineering)\b|\binfrastructure projects?\b/i,
    roles: [
      "BIM developer",
      "geospatial software",
      "construction technology",
      "engineering software developer",
    ],
  },
};

const CORE =
  /\b(software|sde|swe|sdet|developer|programmer|full[- ]?stack|back[- ]?end|front[- ]?end|web engineer|mobile engineer|android|ios engineer|platform engineer|devops|site reliability|sre|infrastructure engineer|cloud engineer|systems? engineer|data engineer|machine learning|ml engineer|ai engineer|applied ai|deep learning|research engineer|(?:ai|ml|llm|nlp|speech|computer vision) (?:\w+ )?(?:engineer|intern|scientist|researcher)|forward deployed engineer|quality engineer|test engineer|qa engineer|automation engineer|member of technical staff|engineering intern|technology intern|tech intern|kernel|compiler|firmware|embedded)\b/i;
const ADJACENT =
  /\b(developer (?:advocate|relations|experience)|devrel|technical support engineer|support engineer|solutions? engineer|solutions? architect|integration engineer|implementation engineer|technical writer|documentation engineer|data scientist|data analyst|data science|analytics engineer|product analyst|security (?:engineer|researcher|analyst|consultant)|penetration|bioinformatics|computational|geospatial|gis|bim|simulation|robotics|open source|community engineer|technical (?:associate|consultant|program)|research (?:intern|associate|assistant)|quantitative|(?:graduate|trainee|associate|junior|founding) engineer|engineer trainee|product engineer|prompt engineer|hardware engineer|network engineer)\b/i;
const NOT_SOFTWARE =
  /\b(sales|account (?:executive|manager)|recruit\w*|talent|hr\b|people (?:ops|partner)|finance|accountant|legal|counsel|marketing|payroll|procurement|facilities|customer success|business development|video editor|content|copywriter|office|executive assistant|insurance|collections|kirana|telecall\w*|driver|nurse|teacher)\b/i;

export function readFamily(title: string): {
  family: RoleFamily;
  reason: string;
} {
  const adjacent = title.match(ADJACENT);
  const core = title.match(CORE);
  if (
    NOT_SOFTWARE.test(title) &&
    !/\b(software|developer|engineer)\b/i.test(title)
  )
    return { family: "off", reason: "Not a technical role" };
  if (
    /\b(sales|pre-?sales|customer) (?:development|success)?\s*engineer\b/i.test(
      title,
    )
  )
    return { family: "off", reason: "Sales or customer role" };
  if (
    core &&
    !(adjacent && /support|solutions?|advocate|writer/i.test(adjacent[0]))
  )
    return { family: "core", reason: "Software role" };
  if (adjacent)
    return {
      family: "adjacent",
      reason: `Near software: ${adjacent[0].toLowerCase()}`,
    };
  return {
    family: "off",
    reason: "Title is not software or a neighbouring role",
  };
}

export function skillsIn(text: string): string[] {
  return Object.entries(SKILLS)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
}
export function domainsIn(text: string): string[] {
  return Object.entries(DOMAINS)
    .filter(([, domain]) => domain.proof.test(text))
    .map(([name]) => name);
}

/** Splits required skills from ones listed as a bonus. */
function requirements(
  description: string,
): Array<{ skill: string; required: boolean }> {
  const bonus = description.search(
    /\b(?:nice[- ]to[- ]have|good[- ]to[- ]have|bonus|preferred (?:qualifications|skills)|plus points|brownie points|it'?s a plus)\b/i,
  );
  const must = bonus > 200 ? description.slice(0, bonus) : description;
  const needed = new Set(skillsIn(must));
  return skillsIn(description).map((skill) => ({
    skill,
    required: needed.has(skill),
  }));
}

type Asks = {
  needs: ReturnType<typeof requirements>;
  domains: string[];
};
const asked = new Map<string, Asks>();

/** What a posting asks for. Its words do not change when your proof does. */
function asksFor(title: string, description: string): Asks {
  const text = `${title}\n${description}`;
  let asks = asked.get(text);
  if (!asks) {
    asks = {
      needs: requirements(description),
      domains: Object.entries(DOMAINS)
        .filter(([, domain]) => domain.posting.test(text))
        .map(([name]) => name),
    };
    if (asked.size > 20_000) asked.clear();
    asked.set(text, asks);
  }
  return asks;
}

export function scoreFit(
  title: string,
  description: string,
  proof: ProofItem[],
  listed: string[],
): RoleFit {
  const { family, reason } = readFamily(title);
  const usable = proof.filter((item) => item.status === "confirmed");
  const asks = asksFor(title, description);
  const skills = asks.needs.map(({ skill, required }) => ({
    skill,
    required,
    proofIds: usable
      .filter((item) => item.skills.includes(skill))
      .map((item) => item.id),
    listed: listed.includes(skill),
  }));
  const mine = new Set(usable.flatMap((item) => item.domains));
  const domains = asks.domains.filter((name) => mine.has(name));

  let got = 0;
  let total = 0;
  for (const item of skills) {
    const weight = item.required ? 1 : 0.4;
    total += weight;
    got += weight * (item.proofIds.length > 0 ? 1 : item.listed ? 0.5 : 0);
  }
  // A small prior stops a posting naming one skill from looking perfect.
  const cover = got / (total + 1.5);
  const score =
    cover +
    Math.min(domains.length, 2) * 0.12 +
    (readLevel(title) === "early" ? 0.1 : 0) -
    (family === "adjacent" ? 0.05 : 0);
  let band: FitBand = "weak";
  if (description.length < 300 || skills.length === 0) band = "unread";
  else if (score >= 0.62) band = "strong";
  else if (score >= 0.42) band = "good";
  else if (score >= 0.25) band = "stretch";
  return {
    family,
    familyReason: reason,
    band,
    score: Math.round(score * 1000) / 1000,
    skills,
    domains,
  };
}

/** Not another field, not a senior title, and at most two years asked. */
export const suitsBeginner = (title: string, description: string) =>
  readFamily(title).family !== "off" &&
  readLevel(title) !== "senior" &&
  (readYears(description)?.years ?? 0) <= 2;

export const titleKey = (employer: string, title: string) =>
  `${employer.toLowerCase().trim()}|${normalizeTitle(title)}`;

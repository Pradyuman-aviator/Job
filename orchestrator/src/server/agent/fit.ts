/** Role fit from verified work. No model is involved and no odds are claimed. */
import type {
  FitBand,
  ProofItem,
  RoleFamily,
  RoleFit,
} from "@shared/agent-types";
import { readLevel } from "./eligibility";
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


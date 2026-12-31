import type { LlmMessage } from "../types";
import { buildHeaders, joinUrl } from "../utils/http";
import { getNestedValue } from "../utils/object";
import {
  buildChatCompletionsBody,
  createProviderStrategy,
  extractChatCompletionsText,
} from "./factory";

/** Local models read only 4,096 tokens by default. A resume and a job need more. */
const CONTEXT = 12_288;

const toNativeMessage = ({ role, content }: LlmMessage) => {
  if (typeof content === "string") return { role, content };
  const images = content.flatMap((part) =>
    part.type === "text" ? [] : [part.imageUrl.replace(/^data:[^,]*,/, "")],
  );
  return {
    role,
    content: content
      .flatMap((part) => (part.type === "text" ? [part.text] : []))
      .join("\n"),
    ...(images.length > 0 ? { images } : {}),
  };
};

export const ollamaStrategy = createProviderStrategy({
  provider: "ollama",
  defaultBaseUrl: "http://localhost:11434",
  requiresApiKey: false,
  modes: ["json_schema", "text", "none"],
  validationPaths: ["/v1/models", "/api/tags"],
  buildRequest: ({ mode, baseUrl, apiKey, model, messages, jsonSchema }) => {
    return {
      url: joinUrl(baseUrl, "/v1/chat/completions"),
      headers: buildHeaders({ apiKey, provider: "ollama" }),
      body: buildChatCompletionsBody({ mode, model, messages, jsonSchema }),
    };
  },
  extractText: extractChatCompletionsText,
});

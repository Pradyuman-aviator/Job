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

/**
 * Qwen thinks at length by default and can end with an empty answer. Only
 * Ollama's own address can turn that off and read a longer prompt.
 */
export const usesNativeChat = (model: string) => /qwen|jobpilot/i.test(model);

export const buildNativeChatRequest = (args: {
  baseUrl: string;
  model: string;
  messages: LlmMessage[];
  format?: unknown;
}) => ({
  url: joinUrl(args.baseUrl, "/api/chat"),
  body: {
    model: args.model,
    messages: args.messages.map(toNativeMessage),
    stream: false,
    think: false,
    options: { temperature: 0, presence_penalty: 0, num_ctx: CONTEXT },
    ...(args.format ? { format: args.format } : {}),
  },
});

export const ollamaStrategy = createProviderStrategy({
  provider: "ollama",
  defaultBaseUrl: "http://localhost:11434",
  requiresApiKey: false,
  modes: ["json_schema", "text", "none"],
  validationPaths: ["/v1/models", "/api/tags"],
  buildRequest: ({ mode, baseUrl, apiKey, model, messages, jsonSchema }) => {
    const headers = buildHeaders({ apiKey, provider: "ollama" });
    // Qwen thinks at length by default and can end with an empty answer. Only
    // Ollama's own address can turn that off and read a longer prompt.
    if (/qwen|jobpilot/i.test(model))
      return {
        url: joinUrl(baseUrl, "/api/chat"),
        headers,
        body: {
          model,
          messages: messages.map(toNativeMessage),
          stream: false,
          think: false,
          options: { temperature: 0, presence_penalty: 0, num_ctx: CONTEXT },
          ...(mode === "json_schema" ? { format: jsonSchema.schema } : {}),
        },
      };
    return {
      url: joinUrl(baseUrl, "/v1/chat/completions"),
      headers,
      body: buildChatCompletionsBody({ mode, model, messages, jsonSchema }),
    };
  },
  extractText: (response) => {
    const native = getNestedValue(response, ["message", "content"]);
    return typeof native === "string"
      ? native
      : extractChatCompletionsText(response);
  },
});

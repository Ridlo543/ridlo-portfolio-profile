import { z } from "zod";
import { KNOWLEDGE_CHUNKS } from "./knowledge";
import {
  buildOutOfScopeReply,
  buildSystemPrompt,
  classifyResponseLength,
  extractValidCitations,
  getMaxTokensForMode,
  sanitizeUserText,
} from "./prompt";
import { checkChatRateLimit, extractClientIp } from "./rateLimit";
import { portfolioRagIndex } from "./retriever";
import type {
  ChatStreamDeltaEvent,
  ChatStreamDoneEvent,
  ChatStreamErrorEvent,
  ChatStreamMetaEvent,
  SourceSummary,
} from "./types";

export interface ChatRuntimeConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  redisUrl?: string;
  redisToken?: string;
  rateLimitMax?: number;
  rateLimitWindowSeconds?: number;
  allowedOrigins?: string[];
  upstreamTimeoutMs?: number;
  streamStallTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const MAX_BODY_BYTES = 16_384;

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Robots-Tag": "noindex, nofollow",
};

const ChatMessageSchema = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("user"),
    content: z.string().trim().min(1).max(800),
  }),
  z.object({
    role: z.literal("assistant"),
    content: z.string().trim().min(1).max(4000),
  }),
]);

export const ChatRequestSchema = z
  .object({
    lang: z.enum(["id", "en", "ja"]).default("id"),
    messages: z.array(ChatMessageSchema).min(1).max(12),
  })
  .refine((data) => data.messages[data.messages.length - 1]?.role === "user", {
    message: "Last message must have role 'user'",
    path: ["messages"],
  });

export function normalizeBaseUrl(raw?: string): string {
  const fallback = "https://router.ainything.online/v1";
  const trimmed = (raw || fallback).trim().replace(/\/+$/, "");
  if (!trimmed) return fallback;
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`;
}

export function normalizeModelName(raw?: string): string {
  const trimmed = (raw || "portofolio-chat").trim();
  if (!trimmed) return "portofolio-chat";
  return trimmed.replace(/^ainyrouter\//i, "");
}

function isAllowedOrigin(
  request: Request,
  allowedOrigins?: string[],
): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  try {
    const originUrl = new URL(origin);
    const reqUrl = new URL(request.url);
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim()
      .split(":")[0];
    if (
      originUrl.hostname === reqUrl.hostname ||
      (forwardedHost && originUrl.hostname === forwardedHost)
    ) {
      return true;
    }

    const isLocalOrigin =
      originUrl.hostname === "localhost" || originUrl.hostname === "127.0.0.1";
    const isLocalReq =
      reqUrl.hostname === "localhost" || reqUrl.hostname === "127.0.0.1";
    if (isLocalOrigin && isLocalReq) return true;

    if (allowedOrigins?.includes(originUrl.origin)) return true;
    return false;
  } catch {
    return false;
  }
}

function containsSensitiveLeak(text: string, apiKey?: string): boolean {
  if (apiKey && apiKey.length >= 8 && text.includes(apiKey)) return true;
  if (/\b(KV_REST_API_TOKEN|UPSTASH_REDIS_REST_TOKEN)\b/.test(text)) return true;
  if (/<\/?retrieved_context>/i.test(text)) return true;
  if (/\b(IDENTITY & PROFILING|STRICT GROUNDING & SECURITY RULES|FORMATTING RULES)\b/.test(text)) {
    return true;
  }
  return false;
}

function jsonError(
  status: number,
  code: string,
  message: string,
  extraHeaders: Record<string, string> = {},
  details?: unknown,
): Response {
  return Response.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    {
      status,
      headers: {
        ...SECURITY_HEADERS,
        "Cache-Control": "no-store, max-age=0",
        ...extraHeaders,
      },
    },
  );
}

function formatSseEvent(event: string, data: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function handleChatHealth(config: ChatRuntimeConfig): Response {
  const facets = Array.from(new Set(KNOWLEDGE_CHUNKS.map((c) => c.facet)));
  return Response.json(
    {
      ok: true,
      corpusChunks: KNOWLEDGE_CHUNKS.length,
      facets,
      retrievalEngine: "hybrid-bm25plus-subword-rrf",
      modelConfigured: Boolean(config.apiKey && config.apiKey.trim().length > 0),
      model: normalizeModelName(config.model),
      redisConfigured: Boolean(config.redisUrl && config.redisToken),
    },
    {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}

export async function handleChatPost(
  request: Request,
  config: ChatRuntimeConfig,
): Promise<Response> {
  const startedAt = performance.now();
  const requestId = crypto.randomUUID();

  if (!isAllowedOrigin(request, config.allowedOrigins)) {
    return jsonError(403, "FORBIDDEN_ORIGIN", "Cross-origin request denied.");
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
      return jsonError(413, "PAYLOAD_TOO_LARGE", "Request payload exceeds limit.");
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonError(400, "INVALID_BODY", "Unable to read request body.");
  }

  if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
    return jsonError(413, "PAYLOAD_TOO_LARGE", "Request payload exceeds limit.");
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = ChatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(
      422,
      "VALIDATION_ERROR",
      "Invalid chat request payload.",
      {},
      z.flattenError(parsed.error),
    );
  }

  const { lang, messages } = parsed.data;
  const sanitizedMessages = messages.map((m) => ({
    role: m.role,
    content: sanitizeUserText(m.content),
  }));

  const latestUser = sanitizedMessages[sanitizedMessages.length - 1];
  if (!latestUser || latestUser.content.length === 0) {
    return jsonError(422, "VALIDATION_ERROR", "Message content cannot be empty.");
  }

  const clientIp = extractClientIp(request);
  const rate = await checkChatRateLimit(clientIp, {
    redisUrl: config.redisUrl,
    redisToken: config.redisToken,
    limit: config.rateLimitMax ?? 20,
    windowSeconds: config.rateLimitWindowSeconds ?? 600,
  });

  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(rate.limit),
    "X-RateLimit-Remaining": String(rate.remaining),
    "X-RateLimit-Reset": String(rate.resetSeconds),
  };

  if (!rate.allowed) {
    return jsonError(
      429,
      "RATE_LIMITED",
      lang === "en"
        ? "Too many requests. Please wait a moment before asking again."
        : lang === "ja"
          ? "リクエストが多すぎます。少し待ってから再度お試しください。"
          : "Terlalu banyak permintaan. Tunggu sebentar sebelum bertanya lagi.",
      {
        ...rateHeaders,
        "Retry-After": String(rate.resetSeconds),
      },
    );
  }

  const history = sanitizedMessages.slice(0, -1);
  const lengthMode = classifyResponseLength(latestUser.content);
  const topK = lengthMode === "detailed" ? 8 : lengthMode === "concise" ? 5 : 6;
  const retrieval = portfolioRagIndex.retrieve(latestUser.content, {
    history,
    topK,
  });

  const sources: SourceSummary[] = retrieval.chunks.map(({ chunk, score }) => ({
    id: chunk.id,
    facet: chunk.facet,
    title: chunk.title,
    snippet: chunk.snippet[lang],
    score,
    action: chunk.action,
  }));

  const metaPayload: ChatStreamMetaEvent = {
    requestId,
    inScope: retrieval.inScope,
    confidence: retrieval.confidence,
    retrievalMs: retrieval.latencyMs,
    facets: retrieval.facets,
    sources,
  };

  if (!retrieval.inScope) {
    const reply = buildOutOfScopeReply(
      lang,
      retrieval.rejectionReason ?? "low_confidence",
    );
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(formatSseEvent("meta", metaPayload));
        controller.enqueue(
          formatSseEvent("delta", { text: reply } satisfies ChatStreamDeltaEvent),
        );
        controller.enqueue(
          formatSseEvent("done", {
            citations: [],
            totalMs: Number((performance.now() - startedAt).toFixed(1)),
          } satisfies ChatStreamDoneEvent),
        );
        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        ...rateHeaders,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  const apiKey = config.apiKey?.trim();
  if (!apiKey) {
    return jsonError(
      503,
      "SERVICE_UNCONFIGURED",
      "Chat service is not configured on this environment.",
      rateHeaders,
    );
  }

  const baseUrl = normalizeBaseUrl(config.baseUrl);
  const model = normalizeModelName(config.model);
  const maxTokens = getMaxTokensForMode(lengthMode);
  const systemPrompt = buildSystemPrompt(lang, retrieval.chunks, lengthMode);
  const fetchFn = config.fetchImpl ?? fetch;

  const headerTimeoutMs = config.upstreamTimeoutMs ?? 25_000;
  const stallTimeoutMs = config.streamStallTimeoutMs ?? 20_000;
  const upstreamController = new AbortController();
  let timedOutStage: "headers" | "stream" | null = null;
  let headerTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    timedOutStage = "headers";
    upstreamController.abort();
  }, headerTimeoutMs);
  const clearHeaderTimer = () => {
    if (headerTimer) {
      clearTimeout(headerTimer);
      headerTimer = null;
    }
  };
  const onClientAbort = () => upstreamController.abort();
  request.signal?.addEventListener("abort", onClientAbort, { once: true });

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchFn(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        stream: true,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: systemPrompt },
          ...sanitizedMessages.slice(-8),
        ],
      }),
      signal: upstreamController.signal,
    });
  } catch {
    clearHeaderTimer();
    request.signal?.removeEventListener("abort", onClientAbort);
    const timedOut = timedOutStage === "headers";
    return jsonError(
      504,
      timedOut ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNREACHABLE",
      timedOut
        ? lang === "en"
          ? "Assistant service did not respond in time. Please try again."
          : lang === "ja"
            ? "アシスタントが時間内に応答しませんでした。もう一度お試しください。"
            : "Layanan asisten tidak merespons tepat waktu. Silakan coba lagi."
        : lang === "en"
          ? "Assistant service is unreachable. Please try again."
          : lang === "ja"
            ? "アシスタントに接続できませんでした。もう一度お試しください。"
            : "Layanan asisten tidak dapat dihubungi. Silakan coba lagi.",
      rateHeaders,
    );
  }

  clearHeaderTimer();

  if (!upstreamResponse.ok || !upstreamResponse.body) {
    request.signal?.removeEventListener("abort", onClientAbort);
    return jsonError(
      502,
      "UPSTREAM_ERROR",
      lang === "en"
        ? "Assistant service returned an error. Please try again shortly."
        : lang === "ja"
          ? "アシスタントサービスでエラーが発生しました。しばらくしてからお試しください。"
          : "Layanan asisten sedang bermasalah. Silakan coba beberapa saat lagi.",
      rateHeaders,
    );
  }

  const allowedIds = sources.map((s) => s.id);
  const reader = upstreamResponse.body.getReader();
  const decoder = new TextDecoder();

  let cancelled = false;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  const clearStallTimer = () => {
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  };
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(formatSseEvent("meta", metaPayload));

      let buffer = "";
      let fullText = "";
      let usage: ChatStreamDoneEvent["usage"] | undefined;
      let blockedBySecurity = false;

      const armStallTimer = () => {
        clearStallTimer();
        stallTimer = setTimeout(() => {
          timedOutStage = "stream";
          upstreamController.abort();
        }, stallTimeoutMs);
      };

      const processUpstreamLine = (rawLine: string) => {
        if (cancelled || blockedBySecurity) return;
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) return;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") return;

        try {
          const parsedChunk = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string | null } }>;
            usage?: {
              prompt_tokens?: number;
              completion_tokens?: number;
              total_tokens?: number;
            };
          };

          const deltaText = parsedChunk.choices?.[0]?.delta?.content;
          if (typeof deltaText === "string" && deltaText.length > 0) {
            const candidateFull = fullText + deltaText;
            if (containsSensitiveLeak(candidateFull, apiKey)) {
              blockedBySecurity = true;
              upstreamController.abort();
              controller.enqueue(
                formatSseEvent("error", {
                  code: "SECURITY_FILTERED",
                  message:
                    lang === "en"
                      ? "Response blocked by security filter."
                      : lang === "ja"
                        ? "セキュリティフィルターにより応答がブロックされました。"
                        : "Respons diblokir oleh filter keamanan.",
                } satisfies ChatStreamErrorEvent),
              );
              return;
            }
            fullText = candidateFull;
            controller.enqueue(
              formatSseEvent("delta", {
                text: deltaText,
              } satisfies ChatStreamDeltaEvent),
            );
          }

          if (parsedChunk.usage) {
            usage = {
              promptTokens: parsedChunk.usage.prompt_tokens,
              completionTokens: parsedChunk.usage.completion_tokens,
              totalTokens: parsedChunk.usage.total_tokens,
            };
          }
        } catch {
          // Ignore malformed partial SSE lines
        }
      };

      try {
        armStallTimer();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          armStallTimer();
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            processUpstreamLine(rawLine);
            if (blockedBySecurity || cancelled) break;
          }
          if (blockedBySecurity || cancelled) break;
        }

        if (!blockedBySecurity && !cancelled) {
          buffer += decoder.decode();
          if (buffer.trim()) {
            processUpstreamLine(buffer);
          }
        }

        if (!blockedBySecurity && !cancelled) {
          const citations = extractValidCitations(fullText, allowedIds);
          controller.enqueue(
            formatSseEvent("done", {
              citations,
              totalMs: Number((performance.now() - startedAt).toFixed(1)),
              ...(usage ? { usage } : {}),
            } satisfies ChatStreamDoneEvent),
          );
        }
      } catch {
        if (!cancelled && !blockedBySecurity) {
          const stalled = timedOutStage === "stream";
          try {
            controller.enqueue(
              formatSseEvent("error", {
                code: stalled ? "UPSTREAM_TIMEOUT" : "STREAM_INTERRUPTED",
                message: stalled
                  ? lang === "en"
                    ? "The answer took too long to finish. Please try again."
                    : lang === "ja"
                      ? "回答の生成に時間がかかりすぎました。もう一度お試しください。"
                      : "Jawaban terlalu lama selesai. Silakan coba lagi."
                  : lang === "en"
                    ? "Response stream was interrupted."
                    : lang === "ja"
                      ? "応答ストリームが中断されました。"
                      : "Aliran jawaban terputus.",
              } satisfies ChatStreamErrorEvent),
            );
          } catch {
            // Stream already closed
          }
        }
      } finally {
        clearStallTimer();
        request.signal?.removeEventListener("abort", onClientAbort);
        reader.releaseLock();
        try {
          controller.close();
        } catch {
          // Stream already closed or cancelled
        }
      }
    },
    cancel() {
      cancelled = true;
      clearStallTimer();
      request.signal?.removeEventListener("abort", onClientAbort);
      upstreamController.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...SECURITY_HEADERS,
      ...rateHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

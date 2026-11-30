import type { APIRoute } from "astro";
import {
  BASE_URL,
  KV_REST_API_URL,
  MODEL,
  UPSTASH_REDIS_REST_URL,
  getSecret,
} from "astro:env/server";
import {
  handleChatHealth,
  handleChatPost,
  type ChatRuntimeConfig,
} from "../../lib/rag/chatHandler";

export const prerender = false;

function getRuntimeConfig(): ChatRuntimeConfig {
  return {
    baseUrl: BASE_URL,
    apiKey: getSecret("API_KEY"),
    model: MODEL,
    redisUrl: UPSTASH_REDIS_REST_URL ?? KV_REST_API_URL,
    redisToken:
      getSecret("UPSTASH_REDIS_REST_TOKEN") ?? getSecret("KV_REST_API_TOKEN"),
  };
}

export const GET: APIRoute = () => {
  return handleChatHealth(getRuntimeConfig());
};

export const POST: APIRoute = async ({ request }) => {
  return handleChatPost(request, getRuntimeConfig());
};

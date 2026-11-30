import type { APIRoute } from "astro";
import { Redis } from "@upstash/redis";
import {
  KV_REST_API_URL,
  UPSTASH_REDIS_REST_URL,
  getSecret,
} from "astro:env/server";

export const prerender = false;

const BASE_VISITOR_COUNT = 1099;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const VISITOR_COOKIE = "ridlo_visitor_id";
const VISITOR_SET_KEY = "portfolio:visitors";
const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{16,80}$/;

const RESPONSE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Content-Type": "application/json",
  "X-Content-Type-Options": "nosniff",
};

function getCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const [cookieName, ...valueParts] = part.trim().split("=");
    if (cookieName === name) {
      try {
        return decodeURIComponent(valueParts.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function createVisitorId(): string {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function createCookie(visitorId: string): string {
  return [
    `${VISITOR_COOKIE}=${encodeURIComponent(visitorId)}`,
    "Path=/",
    `Max-Age=${COOKIE_MAX_AGE}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
  ].join("; ");
}

function jsonResponse(
  body: Record<string, boolean | number | string>,
  init: ResponseInit = {},
): Response {
  return Response.json(body, {
    ...init,
    headers: {
      ...RESPONSE_HEADERS,
      ...init.headers,
    },
  });
}

export const GET: APIRoute = async ({ request }) => {
  const url = UPSTASH_REDIS_REST_URL ?? KV_REST_API_URL;
  const token =
    getSecret("UPSTASH_REDIS_REST_TOKEN") ?? getSecret("KV_REST_API_TOKEN");

  if (!url || !token) {
    return jsonResponse({ count: BASE_VISITOR_COUNT, fallback: true, ok: false });
  }

  const existingVisitorId = getCookie(request, VISITOR_COOKIE);
  const hasValidVisitorId =
    Boolean(existingVisitorId) && VISITOR_ID_PATTERN.test(existingVisitorId ?? "");
  const visitorId = hasValidVisitorId ? (existingVisitorId as string) : createVisitorId();
  const shouldSetCookie = !hasValidVisitorId;

  try {
    const redis = new Redis({ url, token });
    await redis.sadd(VISITOR_SET_KEY, visitorId);
    const uniqueVisitors = await redis.scard(VISITOR_SET_KEY);

    return jsonResponse(
      {
        count: BASE_VISITOR_COUNT + uniqueVisitors,
        fallback: false,
        ok: true,
      },
      shouldSetCookie
        ? { headers: { "Set-Cookie": createCookie(visitorId) } }
        : undefined,
    );
  } catch {
    return jsonResponse({ count: BASE_VISITOR_COUNT, fallback: true, ok: false });
  }
};

export const ALL: APIRoute = () =>
  jsonResponse({ count: BASE_VISITOR_COUNT, ok: false }, { status: 405 });
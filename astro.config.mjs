// @ts-check
import { defineConfig, envField } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@astrojs/react";
import vercel from "@astrojs/vercel";

// https://astro.build/config
export default defineConfig({
  output: "static",
  adapter: vercel({
    maxDuration: 30,
  }),
  devToolbar: {
    enabled: false,
  },
  env: {
    schema: {
      BASE_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
        default: "https://router.ainything.online/v1",
      }),
      API_KEY: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      MODEL: envField.string({
        context: "server",
        access: "public",
        optional: true,
        default: "portofolio-chat",
      }),
      KV_REST_API_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
      }),
      KV_REST_API_TOKEN: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      UPSTASH_REDIS_REST_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
      }),
      UPSTASH_REDIS_REST_TOKEN: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
  integrations: [react()],
});

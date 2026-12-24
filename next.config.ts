import { readFileSync } from "node:fs";
import type { NextConfig } from "next";

/**
 * Cross-origin isolation, which browsers ask for before they hand out SharedArrayBuffer, the memory WebAssembly threads
 * share. "credentialless" still allows files from a CDN, which are then requested without cookies. Safari does not know
 * that value and stays without isolation: everything works there too, because nothing depends on threads.
 * The headers have to be on every response, because a page that is isolated only loads workers that are as well.
 */
export const ISOLATION_HEADERS = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
];

/**
 * The browser may only send requests to StatFlow itself. Whatever happens in a page, it cannot hand the rows of an opened
 * file to another address: not through a bug here, and not through one in a library.
 */
export const CONTENT_POLICY = "connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

const duckdb = JSON.parse(readFileSync("node_modules/@duckdb/duckdb-wasm/package.json", "utf8")) as { version: string };

const config: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_DUCKDB_PATH: `/duckdb/${duckdb.version}` },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        ...ISOLATION_HEADERS,
        { key: "Content-Security-Policy", value: CONTENT_POLICY },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
    { source: "/duckdb/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
  ],
};

export default config;

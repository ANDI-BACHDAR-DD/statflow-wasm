import type { NextConfig } from "next";

/**
 * Cross-origin isolation, which browsers ask for before they hand out SharedArrayBuffer. DuckDB-Wasm needs it to use more
 * than one thread. "credentialless" still allows files from a CDN, which are then requested without cookies. Safari does
 * not know that value and stays without isolation: everything works there too, on one thread.
 * The headers have to be on every response, because a page that is isolated only loads workers that are as well.
 */
export const ISOLATION_HEADERS = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
];

const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        ...ISOLATION_HEADERS,
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};

export default config;

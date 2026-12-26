import type { NextConfig } from "next";

/** Bare stedsider kan laste Clarity etter et aktivt samtykke. */
function csp(frameAncestors: string, sted = false): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com" + (sted ? " https://www.clarity.ms https://scripts.clarity.ms" : ""),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https://tiles.openfreemap.org data: blob:",
    "font-src 'self'",
    "connect-src 'self' https://tiles.openfreemap.org https://vitals.vercel-insights.com https://va.vercel-scripts.com" + (sted ? " https://*.clarity.ms" : ""),
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    `frame-ancestors ${frameAncestors}`,
  ].join("; ");
}

const nextConfig: NextConfig = {
  // Serversider leser generated/steder.json fra disk; sørg for at fila følger med i deployen.
  outputFileTracingIncludes: {
    "/**": ["./generated/steder.json", "./generated/tidligere.json", "./assets/fonts/*.ttf", "./generated/prediksjon.json", "./generated/quiz.json"],
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.smilefjeskartet.no" }],
        destination: "https://smilefjeskartet.no/:path*",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return {
      // Google kjenner /sitemap.xml. Next.js reserverer den adressen for app/sitemap.ts, men med generateSitemaps
      // ligger delene på /sitemap/<id>.xml og ingenting svarer på /sitemap.xml. Indeksen svarer i stedet.
      beforeFiles: [{ source: "/sitemap.xml", destination: "/sitemap-index.xml" }],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        // Alt unntatt /embed/*: bare egne sider kan ramme inn nettstedet.
        source: "/((?!embed/).*)",
        headers: [
          { key: "Content-Security-Policy", value: csp("'self'") },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/sted/:slug",
        headers: [{ key: "Content-Security-Policy", value: csp("'self'", true) }],
      },
      {
        // Widgetene er laget for å bygges inn på andres nettsider (iframe).
        // Ingen X-Frame-Options her: den kan ikke uttrykke «alle», og frame-ancestors styrer innrammingen.
        source: "/embed/:path+",
        headers: [
          { key: "Content-Security-Policy", value: csp("*") },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;

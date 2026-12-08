import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// `vite build --mode preview` makes a static preview build (relative paths, no
// service worker) for sharing as a link. The normal build is the installable PWA.
export default defineConfig(({ mode }) => {
  const isPreview = mode === "preview";
  return {
    base: isPreview ? "./" : "/",
    build: isPreview ? { outDir: "preview-dist" } : undefined,
    plugins: [
      react(),
      !isPreview &&
        VitePWA({
          registerType: "autoUpdate",
          includeAssets: ["apple-touch-icon.png", "icon-192.png", "icon-512.png", "favicon.svg"],
          // The privacy policy is its own page, not part of the app shell.
          workbox: {
            navigateFallbackDenylist: [/^\/privacy-policy\.html$/],
            // Keep the fonts on the phone after the first visit, so later launches don't need Google.
            runtimeCaching: [
              {
                urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/,
                handler: "StaleWhileRevalidate",
                options: { cacheName: "google-fonts-css" },
              },
              {
                urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/,
                handler: "CacheFirst",
                options: { cacheName: "google-fonts-files", expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
              },
            ],
          },
          manifest: {
            name: "PageClarity",
            short_name: "PageClarity",
            description: "Know what's in every book. Content screening for families.",
            start_url: "/",
            scope: "/",
            display: "standalone",
            orientation: "portrait",
            background_color: "#FDF6EC", // cream, matching the logo, for the launch screen
            theme_color: "#FDF8F1",
            lang: "en",
            icons: [
              { src: "icon-192.png", sizes: "192x192", type: "image/png" },
              { src: "icon-512.png", sizes: "512x512", type: "image/png" },
              { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
            ],
          },
        }),
    ],
  };
});

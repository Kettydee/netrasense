import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  type ErrorComponentProps,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AuthProvider } from "../lib/auth";
import { Toaster } from "@/components/ui/sonner";
import { GoldWaveBackground } from "@/components/GoldWaveBackground";
function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-lg text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        {error != null && (
          <details className="mt-4 text-left bg-muted/60 p-3 rounded-lg text-xs font-mono overflow-auto max-h-48 border border-border">
            <summary className="cursor-pointer text-muted-foreground font-semibold">
              Error details
            </summary>
            <pre className="mt-2 whitespace-pre-wrap text-destructive">
              {error instanceof Error ? error.message : String(error)}
            </pre>
          </details>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 cursor-pointer"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      {
        name: "google-site-verification",
        content: "2aOEiArQLzeaMfnPbz5t92mYZZpSYqaeTK0twjvdHJc",
      },
      { title: "NetraSense — Smart Assistive Navigation & Proximity Telemetry" },
      {
        name: "description",
        content:
          "NetraSense is an intelligent assistive navigation and proximity telemetry dashboard designed for visually impaired users and caregivers.",
      },
      {
        name: "keywords",
        content:
          "NetraSense, netrasense, assistive navigation, smart obstacle detection, proximity telemetry, IoT navigation, caregiver alerts",
      },
      { name: "robots", content: "index, follow" },
      { name: "author", content: "NetraSense" },
      { property: "og:title", content: "NetraSense — Assistive Navigation & Telemetry" },
      {
        property: "og:description",
        content:
          "Real-time obstacle radar, haptic alerts, emergency medical contacts, and smart navigation stats.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "NetraSense" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "NetraSense — Assistive Navigation & Telemetry" },
      {
        name: "twitter:description",
        content: "Smart assistive navigation and live telemetry dashboard.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    const stored = window.localStorage.getItem("netrasense:theme");
    if (stored) document.documentElement.classList.toggle("dark", stored === "dark");
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-cyan-500 focus:text-slate-950 focus:rounded-xl focus:shadow-xl focus:font-bold focus:outline-none"
        >
          Skip to main content
        </a>
        <GoldWaveBackground />
        <Outlet />
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}

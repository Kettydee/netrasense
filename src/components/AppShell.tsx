import { useState, useEffect, useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Menu,
  X,
  LayoutDashboard,
  User,
  Siren,
  FileText,
  Settings,
  LogOut,
  Radio,
  Sun,
  Moon,
  Laptop,
  ShieldCheck,
} from "lucide-react";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { fetchUnifiedStatus } from "@/lib/sensor";
import { webSerialManager } from "@/lib/webSerial";
import { AmbientScene } from "@/components/three/Scene";

// --- Precision Framed Eye Logo Component ---
function NetraSenseFramedEye({ className = "h-8.5 w-auto" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} shrink-0`}
      aria-label="NetraSense Eye Logo"
    >
      {/* Outer Golden Target Reticle Frame */}
      <path
        d="M 22 10 L 10 10 L 10 22 M 78 10 L 90 10 L 90 22 M 10 78 L 10 90 L 22 90 M 90 78 L 90 90 L 78 90"
        stroke="#D4AF37"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Main Eye Contour (Cyan / Deep Teal) */}
      <path
        d="M 14 50 C 28 26, 72 26, 86 50 C 72 74, 28 74, 14 50 Z"
        stroke="#0F52BA"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Outer Golden Concentric Ring */}
      <circle cx="50" cy="50" r="22" stroke="#D4AF37" strokeWidth="5.5" fill="none" />

      {/* Inner Deep Blue Pupil */}
      <circle cx="50" cy="50" r="14" fill="#0F52BA" />

      {/* White Optical Reflection Spot */}
      <circle cx="55" cy="45" r="4" fill="#FFFFFF" />
    </svg>
  );
}

interface AppShellProps {
  title: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
  /**
   * Set while the camera is running. The WebGL backdrop stops drawing so the
   * detection loop keeps the GPU to itself. Remove this to let it run always.
   */
  sceneQuiet?: boolean;
}

const NAV_GROUPS = [
  {
    category: "Overview",
    items: [{ to: "/dashboard", label: "Live Command Center", icon: LayoutDashboard }],
  },
  {
    category: "Monitoring",
    items: [{ to: "/logs", label: "Telemetry History", icon: FileText }],
  },
  {
    category: "Safety",
    items: [
      { to: "/contacts", label: "Emergency & Contacts", icon: Siren },
      { to: "/medical-id", label: "Medical ID Card", icon: ShieldCheck },
    ],
  },
  {
    category: "System",
    items: [
      { to: "/profile", label: "Device & Profile", icon: User },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

type ThemeMode = "light" | "dark" | "system";

function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === "dark") {
    root.classList.add("dark");
  } else if (mode === "light") {
    root.classList.remove("dark");
  } else {
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }
}

export function AppShell({
  title,
  description,
  children,
  actions,
  sceneQuiet = false,
}: AppShellProps) {
  // Laptop: the sidebar is wide or an icon rail. Phone and tablet: it is a
  // drawer that slides over the page, so the content keeps the full width.
  const [isSidebarWide, setIsSidebarWide] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const isSidebarOpen = isSidebarWide || isDrawerOpen;
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [theme, setTheme] = useState<ThemeMode>("system");
  const { signOut } = useAuth();

  useEffect(() => {
    const savedTheme = (localStorage.getItem("netrasense:theme") as ThemeMode) || "system";
    setTheme(savedTheme);
    applyTheme(savedTheme);
  }, []);

  useEffect(() => {
    if (!isDrawerOpen) return;
    const menuButton = menuButtonRef.current;
    const wide = window.matchMedia("(min-width: 1024px)");
    const close = () => setIsDrawerOpen(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    // The drawer can only take focus once it has started to slide in.
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 60);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    wide.addEventListener("change", close);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
      wide.removeEventListener("change", close);
      menuButton?.focus();
    };
  }, [isDrawerOpen]);

  const handleThemeChange = (newTheme: ThemeMode) => {
    setTheme(newTheme);
    localStorage.setItem("netrasense:theme", newTheme);
    applyTheme(newTheme);
  };

  const handleSignOut = async () => {
    try {
      if (signOut) await signOut();
    } catch {
      // safe fallback
    }
    window.location.href = "/";
  };

  const handleSos = () => {
    window.location.href = "/contacts";
  };

  const statusQuery = useQuery({
    queryKey: ["appshell-status"],
    queryFn: fetchUnifiedStatus,
    refetchInterval: 4000,
    retry: false,
  });

  const [isUsbConnected, setIsUsbConnected] = useState(false);

  useEffect(() => {
    return webSerialManager.onStatus((connected) => {
      setIsUsbConnected(connected);
    });
  }, []);

  // Use hardware_status from the API or direct USB Web Serial for accurate connection state.
  const hwStatus = statusQuery.data?.hardware?.arduino;
  const isSensorConnected = isUsbConnected || (hwStatus ? hwStatus.connected : false);
  const isServerReachable = statusQuery.data !== undefined;

  return (
    <div className="relative isolate flex min-h-screen flex-col overflow-x-clip bg-background text-foreground transition-colors lg:flex-row">
      {/* Fixed to the window, so the canvas stays screen-sized on long pages. */}
      <div className="pointer-events-none fixed inset-0 z-0" data-print-hidden>
        <AmbientScene className="scene-layer" paused={sceneQuiet} />
        <div className="scene-veil" />
      </div>

      {/* --- PHONE / TABLET TOP BAR --- */}
      <div
        className="shell-solid sticky top-0 z-30 flex items-center gap-3 border-b border-border px-4 py-2.5 lg:hidden"
        inert={isDrawerOpen}
        data-print-hidden
      >
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setIsDrawerOpen(true)}
          className="flex size-11 items-center justify-center rounded-lg border border-border text-foreground cursor-pointer"
          aria-label="Open menu"
          aria-expanded={isDrawerOpen}
          aria-controls="app-sidebar"
        >
          <Menu className="size-5" />
        </button>
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <NetraSenseFramedEye className="h-7 w-auto" />
          <span className="display-sm text-lg text-foreground">NetraSense</span>
        </Link>
      </div>

      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setIsDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* --- COLLAPSIBLE COMMAND SIDEBAR --- */}
      <aside
        id="app-sidebar"
        className={`shell-solid fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] shrink-0 flex-col overflow-y-auto border-r border-border p-5 transition-all duration-200 ease-in-out motion-reduce:transition-none lg:visible lg:sticky lg:inset-y-auto lg:top-0 lg:z-30 lg:h-dvh lg:max-w-none lg:translate-x-0 ${
          isDrawerOpen ? "visible translate-x-0" : "invisible -translate-x-full"
        } ${isSidebarWide ? "lg:w-64" : "lg:w-20 lg:items-center lg:p-3"}`}
      >
        <div className="w-full">
          {/* Top Branding Section */}
          <div
            className={`flex items-center ${isSidebarOpen ? "justify-between" : "justify-center"}`}
          >
            {isSidebarOpen && (
              <Link to="/dashboard" className="flex items-center gap-3 overflow-hidden group">
                <NetraSenseFramedEye className="h-8 w-auto max-w-[40px] group-hover:scale-105 transition-transform duration-200" />
                <div className="flex flex-col">
                  <span className="display-sm truncate text-lg text-foreground">NetraSense</span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Command centre
                  </span>
                </div>
              </Link>
            )}

            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => {
                if (isDrawerOpen) setIsDrawerOpen(false);
                else setIsSidebarWide((prev) => !prev);
              }}
              className="flex size-11 lg:size-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground cursor-pointer focus:outline-none"
              aria-label={
                isDrawerOpen ? "Close menu" : isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"
              }
              title={
                isDrawerOpen ? "Close menu" : isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"
              }
            >
              {isSidebarOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>

          {/* Brightness / Theme Switcher & Device Connected Part below 'NetraSense' */}
          <div className="mt-4 flex flex-col gap-2.5 border-b border-border pb-4 w-full">
            {/* Theme / Brightness Switcher */}
            <div className="flex w-full items-center justify-center rounded-xl border border-border bg-muted/40 p-1">
              {isSidebarOpen ? (
                <div className="grid w-full grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => handleThemeChange("light")}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-semibold transition-all ${
                      theme === "light"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Sun className="size-3 text-amber-500" />
                    Light
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeChange("dark")}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-semibold transition-all ${
                      theme === "dark"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Moon className="size-3 text-primary" />
                    Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeChange("system")}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-semibold transition-all ${
                      theme === "system"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Laptop className="size-3" />
                    Auto
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    handleThemeChange(
                      theme === "dark" ? "light" : theme === "light" ? "system" : "dark",
                    )
                  }
                  className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
                  title={`Theme: ${theme}`}
                >
                  {theme === "light" && <Sun className="size-4 text-amber-500" />}
                  {theme === "dark" && <Moon className="size-4 text-primary" />}
                  {theme === "system" && <Laptop className="size-4" />}
                </button>
              )}
            </div>

            {/* Arduino Device Connected Status Pill */}
            {isSidebarOpen ? (
              <button
                type="button"
                onClick={() => {
                  if (isUsbConnected) {
                    void webSerialManager.disconnect();
                  } else {
                    void webSerialManager.connect();
                  }
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-[11px] font-bold tracking-wider uppercase transition-colors text-left cursor-pointer ${
                  isSensorConnected
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                    : "border-emerald-500/50 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                }`}
                title={
                  isSensorConnected ? "Click to disconnect USB" : "Click to connect USB device"
                }
              >
                <div className="flex items-center gap-2 truncate">
                  <span
                    className={`size-2 rounded-full ${
                      isSensorConnected
                        ? "bg-emerald-500 animate-pulse"
                        : "bg-emerald-400 animate-ping"
                    }`}
                  />
                  <span className="truncate">
                    {isSensorConnected
                      ? isUsbConnected
                        ? "USB ONLINE"
                        : "DEVICE ONLINE"
                      : "🔌 CONNECT USB"}
                  </span>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (isUsbConnected) {
                    void webSerialManager.disconnect();
                  } else {
                    void webSerialManager.connect();
                  }
                }}
                className="flex justify-center py-1 cursor-pointer"
                title={isSensorConnected ? "DEVICE ONLINE" : "Click to Connect USB"}
              >
                <span
                  className={`size-3 rounded-full ${
                    isSensorConnected
                      ? "bg-emerald-500 animate-pulse"
                      : "bg-emerald-400 animate-ping"
                  }`}
                />
              </button>
            )}
          </div>

          {/* Grouped Command Navigation */}
          <nav className="mt-5 flex flex-col gap-5 w-full" aria-label="Sidebar Navigation">
            {NAV_GROUPS.map((group) => (
              <div key={group.category} className="flex flex-col gap-1.5">
                {isSidebarOpen && (
                  <span className="px-3 text-xs font-semibold text-muted-foreground">
                    {group.category}
                  </span>
                )}
                {group.items.map(({ to, label, icon: Icon }) => (
                  <Link
                    key={`${group.category}-${to}`}
                    to={to}
                    onClick={() => setIsDrawerOpen(false)}
                    activeProps={{
                      className:
                        "bg-primary/10 text-primary border-l-2 border-primary font-bold shadow-2xs dark:bg-sky-500/10 dark:text-cyan-300 dark:border-cyan-400",
                    }}
                    inactiveProps={{
                      className:
                        "text-muted-foreground hover:bg-muted/80 hover:text-foreground border-l-2 border-transparent",
                    }}
                    className={`flex w-full items-center rounded-r-xl px-3 py-2 text-sm font-medium transition-colors ${
                      isSidebarOpen ? "gap-3 justify-start" : "justify-center rounded-xl"
                    }`}
                    title={!isSidebarOpen ? label : undefined}
                  >
                    <Icon className="size-4 shrink-0" />
                    {isSidebarOpen && <span className="truncate">{label}</span>}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>
      </aside>

      {/* --- MAIN CONTENT VIEWPORT --- */}
      <main
        id="main-content"
        tabIndex={-1}
        inert={isDrawerOpen}
        className="relative z-10 w-full min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 lg:py-8"
      >
        {/* Server unreachable banner */}
        {!isServerReachable && !isUsbConnected && (
          <div
            className="mb-4 flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-600 dark:text-amber-400 animate-pulse"
            role="alert"
          >
            <span className="size-2.5 shrink-0 rounded-full bg-amber-500 animate-pulse" />
            <span>
              Python server unreachable — sensor data, camera feed and AI are offline.
              <span className="ml-2 font-normal text-amber-600/70 dark:text-amber-400/70">
                Start with:{" "}
                <code className="rounded bg-amber-500/10 px-1.5 py-0.5 font-mono text-xs">
                  python vision_server.py
                </code>
              </span>
            </span>
          </div>
        )}
        <header
          className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border/50 pb-4"
          data-print-hidden
        >
          <div>
            <h1 className="display-sm text-3xl">{title}</h1>
            {description && <p className="text-sm text-muted-foreground mt-1">{description}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {actions}

            {/* Direct Web Serial USB connect/disconnect button in main header */}
            {isUsbConnected ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => webSerialManager.disconnect()}
                className="inline-flex items-center gap-2 rounded-2xl border-rose-500/50 bg-rose-500/10 px-4 py-3 h-auto text-sm font-bold text-rose-400 hover:bg-rose-500/20 cursor-pointer shadow-sm transition-all"
                title="Disconnect USB Hardware"
              >
                <span className="size-2 rounded-full bg-rose-400" />
                <span>Disconnect USB</span>
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => webSerialManager.connect()}
                className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 h-auto text-sm font-extrabold text-white shadow-[0_0_20px_rgba(16,185,129,0.35)] border border-emerald-400/60 hover:bg-emerald-500 hover:shadow-[0_0_28px_rgba(16,185,129,0.6)] cursor-pointer active:scale-95 transition-all"
                title="Connect directly to Arduino Uno via USB"
              >
                <span className="size-2 rounded-full bg-white animate-pulse" />
                <span>🔌 Connect USB</span>
              </Button>
            )}

            <button
              type="button"
              onClick={handleSos}
              className="inline-flex items-center gap-3 rounded-2xl bg-red-600 px-6 py-3 text-base font-extrabold tracking-wide text-white shadow-[0_0_20px_rgba(239,68,68,0.4)] border border-red-400/60 hover:bg-red-500 hover:shadow-[0_0_28px_rgba(239,68,68,0.65)] hover:border-red-300 transition-all duration-200 cursor-pointer active:scale-95"
              title="Broadcast SOS Emergency Alert"
            >
              <Siren className="size-5 animate-bounce text-white shrink-0" />
              <span>BROADCAST SOS</span>
            </button>

            {/* Logout Button right next to Broadcast SOS */}
            <Button
              type="button"
              variant="outline"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 rounded-2xl border-border px-4 py-3 h-auto text-sm font-bold text-foreground hover:text-rose-500 hover:border-rose-500/40 hover:bg-rose-500/10 transition-all cursor-pointer"
              title="Log out of NetraSense"
            >
              <LogOut className="size-4 shrink-0 text-muted-foreground" />
              <span>Log out</span>
            </Button>
          </div>
        </header>

        {children}
      </main>
    </div>
  );
}

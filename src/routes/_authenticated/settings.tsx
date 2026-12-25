import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Moon, Radio, Sparkles, Sun, Video, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { GEMINI_API_KEY_STORAGE_KEY } from "@/lib/aiVision";

import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { CAMERA_STREAM_URL_KEY } from "@/components/CameraFeed";
import { speak } from "@/lib/netrasense";
import { SENSOR_SERVER_URL_KEY, SENSOR_SERVER_TOKEN_KEY, serverAuthHeaders } from "@/lib/sensor";

export const Route = createFileRoute("/_authenticated/settings")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Settings & Audio Preferences — NetraSense" },
      {
        name: "description",
        content:
          "Tune voice alerts, spoken thresholds and appearance for the NetraSense dashboard.",
      },
      { property: "og:title", content: "Settings & Audio Preferences — NetraSense" },
      { property: "og:description", content: "Accessibility, audio and appearance preferences." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const [voiceOn, setVoiceOn] = useState(false);
  const [announceNormal, setAnnounceNormal] = useState(false);
  const [threshold, setThreshold] = useState(100);
  const [dark, setDark] = useState(true);
  const [cameraUrl, setCameraUrl] = useState("");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [sensorServerUrl, setSensorServerUrl] = useState("");
  const [sensorServerToken, setSensorServerToken] = useState("");

  useEffect(() => {
    setVoiceOn(window.localStorage.getItem("netrasense:voice") === "on");
    setAnnounceNormal(window.localStorage.getItem("netrasense:announceNormal") === "on");
    setThreshold(Number(window.localStorage.getItem("netrasense:threshold") ?? 100));
    setDark(document.documentElement.classList.contains("dark"));
    setCameraUrl(window.localStorage.getItem(CAMERA_STREAM_URL_KEY) ?? "");
    setGeminiApiKey(window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) ?? "");
    setSensorServerUrl(
      window.localStorage.getItem(SENSOR_SERVER_URL_KEY) ?? "http://localhost:5000",
    );
    setSensorServerToken(window.localStorage.getItem(SENSOR_SERVER_TOKEN_KEY) ?? "");
  }, []);

  function persist(key: string, value: string) {
    window.localStorage.setItem(`netrasense:${key}`, value);
  }

  return (
    <AppShell
      title="Settings & Audio Preferences"
      description="Tune how NetraSense speaks and looks"
    >
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="audio-heading" className="surface-card p-5">
            <h2 id="audio-heading" className="flex items-center gap-2 text-lg font-bold">
              <Volume2 aria-hidden="true" className="size-5 text-primary" />
              Audio feedback engine
            </h2>
            <div className="mt-4 space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
                <div>
                  <Label htmlFor="s-voice" className="text-base font-semibold">
                    Browser voice alerts
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Speaks warnings for Alarming and Collision readings.
                  </p>
                </div>
                <Switch
                  id="s-voice"
                  checked={voiceOn}
                  onCheckedChange={(v) => {
                    setVoiceOn(v);
                    persist("voice", v ? "on" : "off");
                    if (v) speak("Voice alerts enabled.");
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
                <div>
                  <Label htmlFor="s-normal" className="text-base font-semibold">
                    Announce normal readings
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Speak every reading, including safe distances.
                  </p>
                </div>
                <Switch
                  id="s-normal"
                  checked={announceNormal}
                  onCheckedChange={async (v) => {
                    setAnnounceNormal(v);
                    persist("announceNormal", v ? "on" : "off");
                    // Wire to Python AnnouncementTracker
                    try {
                      const serverUrl =
                        window.localStorage.getItem("netrasense:sensorServerUrl") ||
                        "http://localhost:5000";
                      await fetch(`${serverUrl.replace(/\/$/, "")}/api/config`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json", ...serverAuthHeaders() },
                        body: JSON.stringify({ announce_normal: v }),
                      });
                    } catch {
                      /* server offline — setting saved locally */
                    }
                  }}
                />
              </div>
              <div className="rounded-lg border border-border p-4">
                <Label htmlFor="s-threshold" className="text-base font-semibold">
                  Spoken alert threshold: {threshold} cm
                </Label>
                <p className="mb-4 text-sm text-muted-foreground">
                  Obstacles closer than this distance trigger a spoken warning.
                </p>
                <Slider
                  id="s-threshold"
                  min={20}
                  max={400}
                  step={10}
                  value={[threshold]}
                  onValueChange={([v]) => {
                    const next = v ?? 100;
                    setThreshold(next);
                    persist("threshold", String(next));
                  }}
                />
              </div>
              <Button
                variant="outline"
                onClick={() => speak(`Warning: Moving Vehicle at ${threshold} centimeters`)}
              >
                <Volume2 aria-hidden="true" className="size-4" />
                Test spoken alert
              </Button>
            </div>
          </section>

          <section aria-labelledby="camera-heading" className="surface-card p-5">
            <h2 id="camera-heading" className="flex items-center gap-2 text-lg font-bold">
              <Video aria-hidden="true" className="size-5 text-primary" />
              Live camera feed
            </h2>
            <div className="mt-4 space-y-4">
              <div className="rounded-lg border border-border p-4">
                <Label htmlFor="s-camera-url" className="text-base font-semibold">
                  Network camera stream URL / YOLO Vision Server
                </Label>
                <p className="mb-3 text-sm text-muted-foreground">
                  MJPEG stream from the local YOLO Vision server (e.g.{" "}
                  <code className="rounded bg-muted px-1 py-0.5">
                    http://localhost:5000/video_feed
                  </code>
                  ) or an external camera service. Leave blank to use the default localhost YOLO
                  stream or device camera.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="s-camera-url"
                    type="url"
                    inputMode="url"
                    placeholder="http://localhost:5000/video_feed"
                    value={cameraUrl}
                    onChange={(e) => setCameraUrl(e.target.value)}
                  />
                  <Button
                    variant="outline"
                    className="shrink-0"
                    onClick={() => {
                      const next = cameraUrl.trim();
                      persist("cameraStreamUrl", next);
                      speak(next ? "Camera stream URL saved." : "Camera stream URL cleared.");
                    }}
                  >
                    Save
                  </Button>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Changes take effect the next time the dashboard loads.
              </p>
            </div>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="appearance-heading" className="surface-card p-5">
            <h2 id="appearance-heading" className="text-lg font-bold">
              Appearance
            </h2>
            <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-border p-4">
              <div>
                <Label htmlFor="s-theme" className="text-base font-semibold">
                  High-contrast dark mode
                </Label>
                <p className="text-sm text-muted-foreground">
                  Switch between the dark and light high-contrast themes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {dark ? (
                  <Moon aria-hidden="true" className="size-4" />
                ) : (
                  <Sun aria-hidden="true" className="size-4" />
                )}
                <Switch
                  id="s-theme"
                  checked={dark}
                  onCheckedChange={(v) => {
                    setDark(v);
                    document.documentElement.classList.toggle("dark", v);
                    persist("theme", v ? "dark" : "light");
                  }}
                />
              </div>
            </div>
            <div className="mt-4 rounded-lg border border-border p-4 text-sm text-muted-foreground">
              <p className="font-semibold text-foreground">Keyboard navigation</p>
              <p className="mt-1">
                Every control is reachable with Tab and shows a high-contrast focus ring. Use the
                “Skip to main content” link at the top of each page to bypass navigation.
              </p>
            </div>
          </section>

          <section aria-labelledby="sensor-heading" className="surface-card p-5">
            <h2 id="sensor-heading" className="flex items-center gap-2 text-lg font-bold">
              <Radio aria-hidden="true" className="size-5 text-primary" />
              Arduino ultrasonic sensor
            </h2>
            <div className="mt-4 rounded-lg border border-border p-4">
              <Label htmlFor="s-sensor-url" className="text-base font-semibold">
                Sensor server URL
              </Label>
              <p className="mb-3 text-sm text-muted-foreground">
                Address of the Python vision and serial service. The dashboard reads its latest
                Arduino measurement from{" "}
                <code className="rounded bg-muted px-1 py-0.5">/api/latest</code>.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="s-sensor-url"
                  type="url"
                  inputMode="url"
                  placeholder="http://localhost:5000"
                  value={sensorServerUrl}
                  onChange={(e) => setSensorServerUrl(e.target.value)}
                />
                <Button
                  variant="outline"
                  className="shrink-0"
                  onClick={() => {
                    const next = sensorServerUrl.trim().replace(/\/$/, "");
                    window.localStorage.setItem(SENSOR_SERVER_URL_KEY, next);
                    setSensorServerUrl(next);
                    speak(next ? "Sensor server URL saved." : "Sensor server URL cleared.");
                  }}
                >
                  Save
                </Button>
              </div>
            </div>

            <div className="border-t border-border pt-6">
              <Label htmlFor="s-sensor-token" className="text-base font-semibold">
                Vision server access token
              </Label>
              <p className="mb-3 text-sm text-muted-foreground">
                Only needed when the Python server runs on another device on your network. It prints
                a token on startup; paste it here. Leave this empty when the server runs on this
                machine.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="s-sensor-token"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Printed by the server on startup"
                  value={sensorServerToken}
                  onChange={(e) => setSensorServerToken(e.target.value)}
                />
                <Button
                  variant="outline"
                  className="shrink-0"
                  onClick={() => {
                    const next = sensorServerToken.trim();
                    window.localStorage.setItem(SENSOR_SERVER_TOKEN_KEY, next);
                    setSensorServerToken(next);
                    speak(next ? "Access token saved." : "Access token cleared.");
                  }}
                >
                  Save
                </Button>
              </div>
            </div>
          </section>
        </div>

        {/* Gemini AI Multimodal Vision Settings */}
        <section aria-labelledby="gemini-heading" className="surface-card p-5 xl:col-span-2">
          <h2 id="gemini-heading" className="flex items-center gap-2 text-lg font-bold">
            <Sparkles aria-hidden="true" className="size-5 text-primary" />
            Google Gemini Multimodal AI Vision
          </h2>
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border border-border p-4">
              <Label htmlFor="s-gemini-key" className="text-base font-semibold">
                Gemini API Key (Optional)
              </Label>
              <p className="mb-3 text-sm text-muted-foreground">
                Powers real-time natural language scene descriptions (*"What's around me?"*) and
                smart optical currency denomination / medicine document reading. You can get a free
                key from{" "}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary underline underline-offset-4"
                >
                  Google AI Studio
                </a>
                .
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="s-gemini-key"
                  type="password"
                  placeholder="AIzaSy..."
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                />
                <Button
                  variant="outline"
                  className="shrink-0 cursor-pointer"
                  onClick={async () => {
                    const next = geminiApiKey.trim();
                    window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, next);
                    try {
                      const { setGeminiApiKeyOnServer } = await import("@/lib/aiVision");
                      await setGeminiApiKeyOnServer(next);
                    } catch (error) {
                      console.warn("Could not sync Gemini API key to the local server:", error);
                    }
                    toast.success(next ? "Gemini API key saved!" : "Gemini API key cleared.");
                    speak(next ? "Gemini API key saved." : "Gemini API key cleared.");
                  }}
                >
                  Save API Key
                </Button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

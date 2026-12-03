"use client";

import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Radio,
  Video,
  Globe,
  Terminal,
  Copy,
  Check,
  PlugZap,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ClipboardPaste,
  Plus,
  Activity,
  Sparkles,
} from "lucide-react";
import { useProjectStore } from "@/stores/projectStore";
import { apiClient } from "@/lib/api/client";
import { toast } from "sonner";
import { playNotificationSound } from "@/lib/audio/soundEffects";
import { DemoSourcesDrawer } from "@/components/devices/DemoSourcesDrawer";

function getMetricUnit(type: string): string {
  switch (type) {
    case "pm25":
    case "pm10":
    case "dust":
      return "µg/m³";
    case "noise":
      return "dB";
    case "temperature":
      return "°C";
    case "humidity":
      return "%";
    case "gas":
      return "ppm";
    case "vibration":
      return "mm/s";
    case "wind_speed":
      return "km/h";
    case "tilt":
      return "deg";
    default:
      return "units";
  }
}

export function ConnectSourceModal({ trigger }: { trigger?: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [sourceType, setSourceType] = useState<
    "rtsp" | "http" | "mqtt" | "poll"
  >("rtsp");

  // Camera Form States
  const [rtspUrl, setRtspUrl] = useState("");
  const [cameraName, setCameraName] = useState("");
  const [cameraCode, setCameraCode] = useState("");
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    width?: number;
    height?: number;
    fps?: number;
    error?: string;
  } | null>(null);
  const [isAddingCamera, setIsAddingCamera] = useState(false);

  // IoT Sensor Form states
  const [deviceName, setDeviceName] = useState("Tower B Dust Monitor");
  const [sensorType, setSensorType] = useState("pm25");
  const [registeredSensorId, setRegisteredSensorId] = useState<string | null>(
    null,
  );
  const [isRegisteringRestSensor, setIsRegisteringRestSensor] = useState(false);

  // Poll / SSE Sensor states
  const [deviceEndpoint, setDeviceEndpoint] = useState(
    "http://localhost:8090/sensors/gas/stream",
  );
  const [pollDeviceName, setPollDeviceName] = useState(
    "North Pit Hazardous Gas Monitor",
  );
  const [pollSensorType, setPollSensorType] = useState("gas");
  const [pollSensorCode, setPollSensorCode] = useState("");
  const [pollUnit, setPollUnit] = useState("ppm");
  const [isTestingSource, setIsTestingSource] = useState(false);
  const [sourceTestResult, setSourceTestResult] = useState<{
    ok: boolean;
    format?: string;
    value?: number;
    unit?: string;
    ts?: string;
    reported_type?: string;
    warnings?: string[];
    error?: string;
    elapsed_ms?: number;
  } | null>(null);
  const [isAddingSourceSensor, setIsAddingSourceSensor] = useState(false);

  const activeSiteId = useProjectStore((s) => s.activeSiteId);
  const ingestKey = "buildtrack_ingest_secret_key_2026";

  const effectiveSensorId =
    registeredSensorId || "f7cbf373-22c9-414e-82e1-0cc7e60b55fe";
  const [mqttTopic, setMqttTopic] = useState(
    `sites/${activeSiteId || "0907d5cb-7682-48b7-b78d-c999ce138f34"}/sensors/${sensorType}/${effectiveSensorId}`,
  );
  const [copied, setCopied] = useState(false);

  const curlExample = `curl -X POST "http://localhost:8000/api/v1/telemetry/ingest" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${ingestKey}" \\
  -d '{
    "sensor_id": "${effectiveSensorId}",
    "site_id": "${activeSiteId || "0907d5cb-7682-48b7-b78d-c999ce138f34"}",
    "type": "${sensorType}",
    "value": 12.5,
    "unit": "${getMetricUnit(sensorType)}",
    "battery": 96
  }'`;

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Command copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  // Camera Handlers
  const handleTestCamera = async () => {
    if (!rtspUrl.trim()) {
      toast.error("Please paste or enter a stream URL first");
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await apiClient.post<any>("/api/v1/cameras/test-connection", {
        stream_url: rtspUrl.trim(),
      });
      setTestResult(res);
      if (res.ok) {
        toast.success(
          `Stream reachable! (${res.width}x${res.height} @ ${res.fps || 10} FPS)`,
        );
      } else {
        toast.error(
          `Connection failed: ${res.error || "Unable to reach stream"}`,
        );
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail || err?.message || "Connection test failed";
      setTestResult({ ok: false, error: msg });
      toast.error(msg);
    } finally {
      setIsTesting(false);
    }
  };

  const handleConnectCamera = async () => {
    if (!rtspUrl.trim()) {
      toast.error("Please enter a camera stream URL");
      return;
    }
    if (!activeSiteId) {
      toast.error("No active site selected");
      return;
    }

    const derivedName =
      cameraName.trim() ||
      (rtspUrl.includes("excavation")
        ? "Excavation Pit Camera"
        : rtspUrl.includes("tower-crane")
          ? "Tower Crane Camera"
          : rtspUrl.includes("north-gate")
            ? "North Perimeter Gate"
            : rtspUrl.includes("concrete-deck")
              ? "Concrete Pour Deck"
              : rtspUrl.includes("synthetic-yard")
                ? "Synthetic Construction Yard"
                : `Camera ${rtspUrl.split("/").pop()?.replace(".mjpg", "") || "Feed"}`);

    const derivedCode =
      cameraCode.trim() || `CAM-${Math.floor(1000 + Math.random() * 9000)}`;

    setIsAddingCamera(true);
    try {
      await apiClient.post(`/api/v1/sites/${activeSiteId}/cameras`, {
        name: derivedName,
        camera_code: derivedCode,
        stream_url: rtspUrl.trim(),
        fps: testResult?.fps ? Math.round(testResult.fps) : 10,
        is_cv_enabled: true,
      });

      playNotificationSound("success");
      toast.success(`Camera "${derivedName}" connected to site!`);
      await queryClient.invalidateQueries({
        queryKey: ["cameras", activeSiteId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["sites", activeSiteId],
      });
      setOpen(false);
      setRtspUrl("");
      setCameraName("");
      setCameraCode("");
      setTestResult(null);
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Failed to register camera";
      toast.error(msg);
    } finally {
      setIsAddingCamera(false);
    }
  };

  // REST Sensor Registration Handler
  const handleRegisterRestSensor = async () => {
    if (!activeSiteId) {
      toast.error("No active site selected");
      return;
    }
    setIsRegisteringRestSensor(true);
    try {
      const code = `SENS-${sensorType.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const unit = getMetricUnit(sensorType);
      const res = await apiClient.post<any>(
        `/api/v1/sites/${activeSiteId}/sensors`,
        {
          name: deviceName.trim() || `${sensorType.toUpperCase()} Sensor`,
          sensor_code: code,
          sensor_type: sensorType,
          unit: unit,
        },
      );
      setRegisteredSensorId(res.id);
      playNotificationSound("success");
      toast.success(`Sensor registered! ID: ${res.id}`);
      await queryClient.invalidateQueries({
        queryKey: ["sensors", activeSiteId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["sites", activeSiteId],
      });
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Failed to register sensor";
      toast.error(msg);
    } finally {
      setIsRegisteringRestSensor(false);
    }
  };

  // Pull / SSE Source Testing Handler
  const handleTestSource = async () => {
    if (!deviceEndpoint.trim()) {
      toast.error("Please enter a device endpoint URL");
      return;
    }
    setIsTestingSource(true);
    setSourceTestResult(null);
    try {
      const res = await apiClient.post<any>("/api/v1/sensors/test-source", {
        url: deviceEndpoint.trim(),
        sensor_type: pollSensorType,
      });
      setSourceTestResult(res);
      if (res.ok) {
        toast.success(
          `Reachable via ${res.format?.toUpperCase()} (${res.elapsed_ms || 15}ms)! Value: ${res.value} ${res.unit || pollUnit}`,
        );
        if (res.unit) setPollUnit(res.unit);
      } else {
        toast.error(
          `Connection failed: ${res.error || "Unable to reach endpoint"}`,
        );
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail || err?.message || "Source test failed";
      setSourceTestResult({ ok: false, error: msg });
      toast.error(msg);
    } finally {
      setIsTestingSource(false);
    }
  };

  // Pull / SSE Sensor Connect Handler
  const handleConnectSourceSensor = async () => {
    if (!deviceEndpoint.trim()) {
      toast.error("Please enter a device endpoint URL");
      return;
    }
    if (!activeSiteId) {
      toast.error("No active site selected");
      return;
    }
    const derivedName =
      pollDeviceName.trim() || `${pollSensorType.toUpperCase()} Device Stream`;
    const derivedCode =
      pollSensorCode.trim() ||
      `SENS-${pollSensorType.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

    setIsAddingSourceSensor(true);
    try {
      await apiClient.post(`/api/v1/sites/${activeSiteId}/sensors`, {
        name: derivedName,
        sensor_code: derivedCode,
        sensor_type: pollSensorType,
        unit: pollUnit,
        source_url: deviceEndpoint.trim(),
      });
      playNotificationSound("success");
      toast.success(`Connected sensor "${derivedName}" with live pull source!`);
      await queryClient.invalidateQueries({
        queryKey: ["sensors", activeSiteId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["sites", activeSiteId],
      });
      setOpen(false);
      setSourceTestResult(null);
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Failed to connect sensor";
      toast.error(msg);
    } finally {
      setIsAddingSourceSensor(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs font-semibold border-amber-500/40 text-amber-500 hover:bg-amber-500/10 cursor-pointer"
          >
            <PlugZap className="h-3.5 w-3.5" />
            <span>Connect Source</span>
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="p-6 pb-3 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-zinc-950 font-bold shrink-0">
                <PlugZap className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold font-mono">
                  Connect External Hardware & Camera Streams
                </DialogTitle>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Paste your camera feed URL or ingest telemetry from field
                  sensors.
                </p>
              </div>
            </div>
            <DemoSourcesDrawer
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-[11px] font-semibold text-amber-500 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer shrink-0"
                >
                  <Sparkles className="h-3 w-3 mr-1" />
                  <span>Help & Demo List</span>
                </Button>
              }
            />
          </div>
        </DialogHeader>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Protocol selector tabs */}
          <Tabs
            value={sourceType}
            onValueChange={(v) => setSourceType(v as any)}
          >
            <TabsList className="grid grid-cols-4 w-full">
              <TabsTrigger
                value="rtsp"
                className="text-xs gap-1.5 font-semibold"
              >
                <Video className="h-3.5 w-3.5" />
                <span>Camera Feed</span>
              </TabsTrigger>
              <TabsTrigger
                value="http"
                className="text-xs gap-1.5 font-semibold"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>REST / POST</span>
              </TabsTrigger>
              <TabsTrigger
                value="mqtt"
                className="text-xs gap-1.5 font-semibold"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>MQTT Broker</span>
              </TabsTrigger>
              <TabsTrigger
                value="poll"
                className="text-xs gap-1.5 font-semibold"
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>API Polling / SSE</span>
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: RTSP / MJPEG Camera Feed */}
            <TabsContent value="rtsp" className="space-y-4 pt-3 text-xs">
              {/* Simulator Presets */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-amber-500" />
                  Quick Simulator Camera Presets (Port 8090)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      label: "Excavation Cam",
                      url: "http://localhost:8090/cameras/excavation.mjpg",
                      name: "Excavation Pit Camera",
                      code: "CAM-EXCAV-01",
                    },
                    {
                      label: "Tower Crane Hook",
                      url: "http://localhost:8090/cameras/tower-crane.mjpg",
                      name: "Tower Crane Hook Cam",
                      code: "CAM-CRANE-02",
                    },
                    {
                      label: "North Gate",
                      url: "http://localhost:8090/cameras/north-gate.mjpg",
                      name: "North Perimeter Gate",
                      code: "CAM-GATE-03",
                    },
                    {
                      label: "Concrete Deck",
                      url: "http://localhost:8090/cameras/concrete-deck.mjpg",
                      name: "Concrete Pour Deck",
                      code: "CAM-DECK-04",
                    },
                  ].map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      onClick={() => {
                        setRtspUrl(preset.url);
                        setCameraName(preset.name);
                        setCameraCode(preset.code);
                        setTestResult(null);
                      }}
                      className="px-2.5 py-1 text-[11px] rounded-md font-mono bg-zinc-100 hover:bg-amber-500/10 hover:text-amber-500 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 transition cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Endpoint URL Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <Video className="h-3.5 w-3.5 text-amber-500" />
                    Camera Stream URL (MJPEG / RTSP)
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      try {
                        const clip = await navigator.clipboard.readText();
                        if (clip) {
                          setRtspUrl(clip.trim());
                          setTestResult(null);
                          toast.info("Pasted URL from clipboard");
                        }
                      } catch {
                        toast.info(
                          "Paste your endpoint directly into the input",
                        );
                      }
                    }}
                    className="h-6 px-2 text-[11px] gap-1 text-zinc-500 hover:text-amber-500 cursor-pointer"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                    <span>Paste URL</span>
                  </Button>
                </div>
                <Input
                  value={rtspUrl}
                  onChange={(e) => {
                    setRtspUrl(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="Paste stream URL (e.g. http://localhost:8090/cameras/excavation.mjpg)"
                  className="font-mono text-xs bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                />
                <span className="text-[11px] text-zinc-500">
                  Accepts HTTP MJPEG (
                  <code className="font-mono text-amber-500">.mjpg</code>) or
                  RTSP streams from the device simulator or network cameras.
                </span>
              </div>

              {/* Camera Name and Code */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Camera Display Name
                  </label>
                  <Input
                    value={cameraName}
                    onChange={(e) => setCameraName(e.target.value)}
                    placeholder="e.g. Excavation Pit Gate 1"
                    className="h-8 text-xs bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Camera ID / Code
                  </label>
                  <Input
                    value={cameraCode}
                    onChange={(e) => setCameraCode(e.target.value)}
                    placeholder="e.g. CAM-01 (or auto-generated)"
                    className="h-8 text-xs font-mono bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                  />
                </div>
              </div>

              {/* Test Connection Result Box */}
              {testResult && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                    testResult.ok
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                      : "bg-red-500/10 border-red-500/30 text-red-400"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {testResult.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    <div className="font-mono text-[11px]">
                      {testResult.ok ? (
                        <span>
                          Stream Verified: {testResult.width}x
                          {testResult.height} @ {testResult.fps || 10} FPS
                        </span>
                      ) : (
                        <span>
                          Error: {testResult.error || "Connection failed"}
                        </span>
                      )}
                    </div>
                  </div>
                  {testResult.ok && (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/40 text-emerald-400 font-mono text-[10px]"
                    >
                      Ready
                    </Badge>
                  )}
                </div>
              )}

              {/* Live Preview Box if URL is entered */}
              {rtspUrl &&
                (rtspUrl.includes(".mjpg") || rtspUrl.includes(":8090")) && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span className="font-mono">Live Stream Preview</span>
                      <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Streaming
                      </span>
                    </div>
                    <div className="relative aspect-video w-full max-h-44 rounded-lg overflow-hidden bg-black border border-zinc-800 flex items-center justify-center">
                      <img
                        src={rtspUrl}
                        alt="Stream test preview"
                        className="w-full h-full object-cover"
                        onError={() => {}}
                      />
                    </div>
                  </div>
                )}

              {/* Connection Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleTestCamera}
                  disabled={isTesting || !rtspUrl.trim()}
                  className="h-8 text-xs border-zinc-300 dark:border-zinc-700 cursor-pointer"
                >
                  {isTesting ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      Testing...
                    </>
                  ) : (
                    "Test Stream"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="amber"
                  size="sm"
                  onClick={handleConnectCamera}
                  disabled={isAddingCamera || !rtspUrl.trim()}
                  className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  {isAddingCamera ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      Connecting...
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Connect & Add Camera
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>

            {/* Tab 2: HTTP Ingestion */}
            <TabsContent value="http" className="space-y-3 pt-3">
              <div className="grid grid-cols-2 gap-3 text-xs mb-2">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Device Label
                  </label>
                  <Input
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder="e.g. Tower B Dust Monitor"
                    className="h-8 text-xs bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Telemetry Metric Type
                  </label>
                  <select
                    value={sensorType}
                    onChange={(e) => setSensorType(e.target.value)}
                    className="w-full h-8 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-2 text-xs font-mono"
                  >
                    <option value="pm25">Particulate Matter (PM2.5)</option>
                    <option value="pm10">Coarse Dust (PM10)</option>
                    <option value="noise">Acoustic Noise (dB)</option>
                    <option value="temperature">Temperature (°C)</option>
                    <option value="humidity">Relative Humidity (%)</option>
                    <option value="gas">Hazardous Gas (ppm)</option>
                    <option value="vibration">Vibration (mm/s)</option>
                    <option value="wind_speed">Wind Speed (km/h)</option>
                  </select>
                </div>
              </div>

              {/* One-click register button to generate real UUID */}
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs">
                <div>
                  <div className="font-semibold text-amber-500 flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5" />
                    {registeredSensorId
                      ? "Sensor Registered Successfully"
                      : "Register Sensor in Database First"}
                  </div>
                  <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                    {registeredSensorId
                      ? `Sensor UUID: ${registeredSensorId}`
                      : "Generates an official UUID to link incoming telemetry."}
                  </div>
                </div>
                {!registeredSensorId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="amber"
                    onClick={handleRegisterRestSensor}
                    disabled={isRegisteringRestSensor}
                    className="h-7 text-xs font-semibold cursor-pointer"
                  >
                    {isRegisteringRestSensor ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                        Registering...
                      </>
                    ) : (
                      "Register Sensor"
                    )}
                  </Button>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-emerald-500 text-emerald-400 font-mono text-[10px]"
                  >
                    Active ID Linked
                  </Badge>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Direct Ingestion Endpoint
                  </span>
                  <Badge
                    variant="outline"
                    className="font-mono text-[10px] text-amber-500 border-amber-500/30"
                  >
                    POST JSON
                  </Badge>
                </div>
                <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono text-xs text-zinc-800 dark:text-zinc-200 flex items-center justify-between">
                  <span className="truncate">/api/v1/telemetry/ingest</span>
                  <span className="text-[10px] text-zinc-400">
                    Port 8000 / 3000
                  </span>
                </div>
              </div>

              {/* Code Snippet Box */}
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <Terminal className="h-3.5 w-3.5 text-amber-500" />
                    cURL Test Command (Live Parameters)
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopy(curlExample)}
                    className="h-6 px-2 text-[11px] gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
                <pre className="p-3 rounded-lg bg-zinc-950 text-amber-400 font-mono text-[11px] overflow-x-auto border border-zinc-800">
                  {curlExample}
                </pre>
              </div>
            </TabsContent>

            {/* Tab 3: MQTT Broker */}
            <TabsContent value="mqtt" className="space-y-3 pt-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  MQTT Ingestion Topic Pattern
                </label>
                <Input
                  value={mqttTopic}
                  onChange={(e) => setMqttTopic(e.target.value)}
                  className="font-mono text-xs bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                />
                <span className="text-[11px] text-zinc-500">
                  Broker Address:{" "}
                  <b className="font-mono text-zinc-300">
                    mqtt://localhost:1883
                  </b>{" "}
                  (Mosquitto) • Topic:{" "}
                  <code className="font-mono text-amber-500">
                    sites/&#123;site_id&#125;/sensors/&#123;type&#125;/&#123;sensor_id&#125;
                  </code>
                </span>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-400">
                    Publish Test Reading via CLI
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      handleCopy(
                        `mosquitto_pub -h localhost -p 1883 -t '${mqttTopic}' -m '{"value": 12.5, "unit": "ppm"}'`,
                      )
                    }
                    className="h-6 px-2 text-[11px] gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
                <pre className="p-3 rounded-lg bg-zinc-950 text-amber-400 font-mono text-[11px] overflow-x-auto border border-zinc-800">
                  {`mosquitto_pub -h localhost -p 1883 -t '${mqttTopic}' -m '{"value": 12.5, "unit": "ppm"}'`}
                </pre>
              </div>
            </TabsContent>

            {/* Tab 4: API Polling & SSE Stream */}
            <TabsContent value="poll" className="space-y-3 pt-3 text-xs">
              {/* Presets */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-amber-500" />
                  Quick Simulator Sensor Endpoints (Port 8090)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      label: "Gas SSE Stream",
                      url: "http://localhost:8090/sensors/gas/stream",
                      name: "North Pit Gas Monitor",
                      type: "gas",
                      unit: "ppm",
                    },
                    {
                      label: "Temp JSON",
                      url: "http://localhost:8090/sensors/temperature.json",
                      name: "Pour Area Temp Sensor",
                      type: "temperature",
                      unit: "°C",
                    },
                    {
                      label: "Dust JSON",
                      url: "http://localhost:8090/sensors/dust.json",
                      name: "Haul Road PM2.5 Monitor",
                      type: "dust",
                      unit: "µg/m³",
                    },
                    {
                      label: "Vibration SSE",
                      url: "http://localhost:8090/sensors/vibration/stream",
                      name: "Crane Rig Vibration Sensor",
                      type: "vibration",
                      unit: "mm/s",
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setDeviceEndpoint(preset.url);
                        setPollDeviceName(preset.name);
                        setPollSensorType(preset.type);
                        setPollUnit(preset.unit);
                        setSourceTestResult(null);
                      }}
                      className="px-2.5 py-1 text-[11px] rounded-md font-mono bg-zinc-100 hover:bg-amber-500/10 hover:text-amber-500 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 transition cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Endpoint URL Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Device Endpoint URL (BuildTrack Connects via SSE or Polls
                    Every 5s)
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      try {
                        const clip = await navigator.clipboard.readText();
                        if (clip) {
                          setDeviceEndpoint(clip.trim());
                          setSourceTestResult(null);
                          toast.info("Pasted endpoint from clipboard");
                        }
                      } catch {
                        toast.info(
                          "Paste your endpoint directly into the input",
                        );
                      }
                    }}
                    className="h-6 px-2 text-[11px] gap-1 text-zinc-500 hover:text-amber-500 cursor-pointer"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                    <span>Paste Endpoint</span>
                  </Button>
                </div>
                <Input
                  value={deviceEndpoint}
                  onChange={(e) => {
                    setDeviceEndpoint(e.target.value);
                    setSourceTestResult(null);
                  }}
                  placeholder="e.g. http://localhost:8090/sensors/gas/stream"
                  className="font-mono text-xs bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                />
              </div>

              {/* Sensor Parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Device Name
                  </label>
                  <Input
                    value={pollDeviceName}
                    onChange={(e) => setPollDeviceName(e.target.value)}
                    placeholder="e.g. Pit Gas Monitor"
                    className="h-8 text-xs bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Sensor Metric Type
                  </label>
                  <select
                    value={pollSensorType}
                    onChange={(e) => {
                      setPollSensorType(e.target.value);
                      setPollUnit(getMetricUnit(e.target.value));
                    }}
                    className="w-full h-8 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-2 text-xs font-mono"
                  >
                    <option value="gas">Hazardous Gas (ppm)</option>
                    <option value="pm25">Particulate Matter (PM2.5)</option>
                    <option value="dust">Dust Concentration (µg/m³)</option>
                    <option value="temperature">Temperature (°C)</option>
                    <option value="humidity">Relative Humidity (%)</option>
                    <option value="noise">Noise (dB)</option>
                    <option value="vibration">Vibration (mm/s)</option>
                    <option value="tilt">Tilt / Inclination (deg)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Measurement Unit
                  </label>
                  <Input
                    value={pollUnit}
                    onChange={(e) => setPollUnit(e.target.value)}
                    placeholder="e.g. ppm, °C"
                    className="h-8 text-xs font-mono bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                  />
                </div>
              </div>

              {/* Source Test Result Box */}
              {sourceTestResult && (
                <div
                  className={`p-3 rounded-lg border text-xs flex flex-col gap-1.5 ${
                    sourceTestResult.ok
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                      : "bg-red-500/10 border-red-500/30 text-red-400"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {sourceTestResult.ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      <div className="font-mono text-[11px]">
                        {sourceTestResult.ok ? (
                          <span>
                            Connected: {sourceTestResult.format?.toUpperCase()}{" "}
                            stream verified ({sourceTestResult.elapsed_ms || 20}
                            ms)
                          </span>
                        ) : (
                          <span>
                            Error:{" "}
                            {sourceTestResult.error || "Connection failed"}
                          </span>
                        )}
                      </div>
                    </div>
                    {sourceTestResult.ok && (
                      <Badge
                        variant="outline"
                        className="border-emerald-500/40 text-emerald-400 font-mono text-[10px]"
                      >
                        {sourceTestResult.value}{" "}
                        {sourceTestResult.unit || pollUnit}
                      </Badge>
                    )}
                  </div>
                  {sourceTestResult.warnings &&
                    sourceTestResult.warnings.length > 0 && (
                      <div className="text-[10px] text-amber-400/90 font-mono pl-6">
                        Warning: {sourceTestResult.warnings.join(", ")}
                      </div>
                    )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleTestSource}
                  disabled={isTestingSource || !deviceEndpoint.trim()}
                  className="h-8 text-xs border-zinc-300 dark:border-zinc-700 cursor-pointer"
                >
                  {isTestingSource ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      Testing Endpoint...
                    </>
                  ) : (
                    "Test Sensor Source"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="amber"
                  size="sm"
                  onClick={handleConnectSourceSensor}
                  disabled={isAddingSourceSensor || !deviceEndpoint.trim()}
                  className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  {isAddingSourceSensor ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      Connecting...
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Connect & Add Sensor
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>
          </Tabs>

          {/* Action Footer */}
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <span className="text-[11px] text-zinc-500 font-mono">
              Status: Ready to connect
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
                className="text-xs border-zinc-300 dark:border-zinc-700 cursor-pointer"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

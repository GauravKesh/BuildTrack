"use client";

import React, { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  HelpCircle,
  Video,
  Radio,
  Globe,
  Terminal,
  Copy,
  Check,
  ExternalLink,
  Sparkles,
  PlugZap,
  Activity,
  Layers,
  Search,
} from "lucide-react";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "sonner";

interface DemoSourcesDrawerProps {
  trigger?: React.ReactNode;
}

export function DemoSourcesDrawer({ trigger }: DemoSourcesDrawerProps) {
  const [open, setOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"cameras" | "sensors" | "mqtt" | "rest">("cameras");

  const activeSiteId = useProjectStore((s) => s.activeSiteId) || "0907d5cb-7682-48b7-b78d-c999ce138f34";
  const ingestKey = "buildtrack_ingest_secret_key_2026";

  const handleCopy = (text: string, key: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(`Copied ${label} to clipboard!`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const cameraSources = [
    {
      id: "cam-excavation",
      name: "Excavation Pit Camera",
      code: "CAM-EXCAV-01",
      type: "Live MJPEG Stream",
      resolution: "960x540 @ 10 FPS",
      url: "http://localhost:8090/cameras/excavation.mjpg",
      snapshotUrl: "http://localhost:8090/cameras/excavation.jpg",
      description: "Trench safety, excavator movement & PPE compliance monitoring.",
      tags: ["Trench", "Heavy Machinery", "PPE"],
    },
    {
      id: "cam-crane",
      name: "Tower Crane Hook Camera",
      code: "CAM-CRANE-02",
      type: "Live MJPEG Stream",
      resolution: "960x540 @ 10 FPS",
      url: "http://localhost:8090/cameras/tower-crane.mjpg",
      snapshotUrl: "http://localhost:8090/cameras/tower-crane.jpg",
      description: "Suspended load exclusion zone & ground worker hardhat checks.",
      tags: ["Crane", "Overhead Lift", "Hardhat"],
    },
    {
      id: "cam-gate",
      name: "North Perimeter Gate",
      code: "CAM-GATE-03",
      type: "Live MJPEG Stream",
      resolution: "960x540 @ 10 FPS",
      url: "http://localhost:8090/cameras/north-gate.mjpg",
      snapshotUrl: "http://localhost:8090/cameras/north-gate.jpg",
      description: "Access control, vehicle transit & high-visibility safety vest validation.",
      tags: ["Access", "Hi-Vis Vest", "Perimeter"],
    },
    {
      id: "cam-deck",
      name: "Concrete Pour Deck",
      code: "CAM-DECK-04",
      type: "Live MJPEG Stream",
      resolution: "960x540 @ 10 FPS",
      url: "http://localhost:8090/cameras/concrete-deck.mjpg",
      snapshotUrl: "http://localhost:8090/cameras/concrete-deck.jpg",
      description: "High-density concrete slab pour & edge fall protection enforcement.",
      tags: ["Structural", "Deck", "Fall Protection"],
    },
    {
      id: "cam-yard",
      name: "Synthetic Construction Yard",
      code: "CAM-YARD-05",
      type: "Live MJPEG Stream",
      resolution: "960x540 @ 10 FPS",
      url: "http://localhost:8090/cameras/synthetic-yard.mjpg",
      snapshotUrl: "http://localhost:8090/cameras/synthetic-yard.jpg",
      description: "Simulated worker anomalies and continuous dynamic site activity.",
      tags: ["AI Simulation", "Anomalies", "24/7"],
    },
  ];

  const localVideoFiles = [
    { name: "Excavator Groundwork (HD MP4)", path: "/videos/19241054-hd_1920_1080_30fps.mp4" },
    { name: "Tower Crane Lift (HD MP4)", path: "/videos/5674342-hd_1920_1080_30fps.mp4" },
    { name: "Perimeter Site Gate (UHD MP4)", path: "/videos/12229456_3840_2160_24fps.mp4" },
    { name: "Structural Deck Pour (UHD MP4)", path: "/videos/13261762_3840_2160_24fps.mp4" },
  ];

  const sensorSources = [
    {
      id: "sens-gas",
      name: "Hazardous Gas Detector",
      sensorCode: "SENS-GAS-01",
      metricType: "gas",
      unit: "ppm",
      typicalRange: "10 - 50 ppm (Alarm > 25 ppm)",
      sseUrl: "http://localhost:8090/sensors/gas-a2qp/stream",
      jsonUrl: "http://localhost:8090/sensors/gas-a2qp/latest",
      historyUrl: "http://localhost:8090/sensors/gas-a2qp",
      description: "Detects toxic combustible gases and VOC concentrations in confined zones.",
    },
    {
      id: "sens-temp",
      name: "Concrete Cure Temp Sensor",
      sensorCode: "SENS-TEMP-01",
      metricType: "temperature",
      unit: "°C",
      typicalRange: "18 - 38 °C (Critical > 35 °C)",
      sseUrl: "http://localhost:8090/sensors/temp-001/stream",
      jsonUrl: "http://localhost:8090/sensors/temp-001/latest",
      historyUrl: "http://localhost:8090/sensors/temp-001",
      description: "Thermal monitoring during concrete hydration and high-heat worker safety.",
    },
    {
      id: "sens-vib",
      name: "Crane Rig Vibration Sensor",
      sensorCode: "SENS-VIB-01",
      metricType: "vibration",
      unit: "mm/s",
      typicalRange: "0.5 - 8.0 mm/s (Alert > 5.0 mm/s)",
      sseUrl: "http://localhost:8090/sensors/vib-001/stream",
      jsonUrl: "http://localhost:8090/sensors/vib-001/latest",
      historyUrl: "http://localhost:8090/sensors/vib-001",
      description: "Structural resonance on scaffolding, sheet piles, and crane rig mounts.",
    },
    {
      id: "sens-noise",
      name: "Acoustic Noise Dosimeter",
      sensorCode: "SENS-NOISE-01",
      metricType: "noise",
      unit: "dB",
      typicalRange: "65 - 92 dB (OSHA Limit > 85 dB)",
      sseUrl: "http://localhost:8090/sensors/noise-001/stream",
      jsonUrl: "http://localhost:8090/sensors/noise-001/latest",
      historyUrl: "http://localhost:8090/sensors/noise-001",
      description: "Hearing protection compliance and perimeter neighborhood noise control.",
    },
  ];

  const mqttTopics = [
    {
      id: "mqtt-gas",
      name: "Gas Ingestion Topic",
      type: "gas",
      sensorId: "f7cbf373-22c9-414e-82e1-0cc7e60b55fe",
      topic: `sites/${activeSiteId}/sensors/gas/f7cbf373-22c9-414e-82e1-0cc7e60b55fe`,
      command: `mosquitto_pub -h localhost -p 1883 -t 'sites/${activeSiteId}/sensors/gas/f7cbf373-22c9-414e-82e1-0cc7e60b55fe' -m '{"value": 42.5, "unit": "ppm", "battery": 94}'`,
    },
    {
      id: "mqtt-temp",
      name: "Temperature Ingestion Topic",
      type: "temperature",
      sensorId: "34fb873a-5c3b-4746-9600-f5790ec21e3b",
      topic: `sites/${activeSiteId}/sensors/temperature/34fb873a-5c3b-4746-9600-f5790ec21e3b`,
      command: `mosquitto_pub -h localhost -p 1883 -t 'sites/${activeSiteId}/sensors/temperature/34fb873a-5c3b-4746-9600-f5790ec21e3b' -m '{"value": 28.4, "unit": "°C", "battery": 97}'`,
    },
    {
      id: "mqtt-vib",
      name: "Vibration Ingestion Topic",
      type: "vibration",
      sensorId: "7e6a5ccf-e8bf-42de-9383-b4b4d6b10587",
      topic: `sites/${activeSiteId}/sensors/vibration/7e6a5ccf-e8bf-42de-9383-b4b4d6b10587`,
      command: `mosquitto_pub -h localhost -p 1883 -t 'sites/${activeSiteId}/sensors/vibration/7e6a5ccf-e8bf-42de-9383-b4b4d6b10587' -m '{"value": 3.8, "unit": "mm/s", "battery": 89}'`,
    },
    {
      id: "mqtt-dust",
      name: "Particulate Dust (PM2.5) Topic",
      type: "pm25",
      sensorId: "93f62e29-ed2b-4ded-ba91-330185ec6b7d",
      topic: `sites/${activeSiteId}/sensors/pm25/93f62e29-ed2b-4ded-ba91-330185ec6b7d`,
      command: `mosquitto_pub -h localhost -p 1883 -t 'sites/${activeSiteId}/sensors/pm25/93f62e29-ed2b-4ded-ba91-330185ec6b7d' -m '{"value": 52.0, "unit": "µg/m³", "battery": 91}'`,
    },
  ];

  const restCurlExample = `curl -X POST "http://localhost:8000/api/v1/telemetry/ingest" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${ingestKey}" \\
  -d '{
    "sensor_id": "f7cbf373-22c9-414e-82e1-0cc7e60b55fe",
    "site_id": "${activeSiteId}",
    "type": "pm25",
    "value": 42.5,
    "unit": "µg/m³",
    "battery": 95
  }'`;

  // Filter items by search query
  const q = search.toLowerCase().trim();
  const filteredCameras = cameraSources.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.url.toLowerCase().includes(q) || c.tags.some((t) => t.toLowerCase().includes(q))
  );
  const filteredSensors = sensorSources.filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.metricType.toLowerCase().includes(q) || s.sseUrl.toLowerCase().includes(q)
  );
  const filteredMqtt = mqttTopics.filter(
    (m) => !q || m.name.toLowerCase().includes(q) || m.topic.toLowerCase().includes(q) || m.type.toLowerCase().includes(q)
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger || (
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 text-xs font-semibold border-amber-500/40 text-amber-500 hover:bg-amber-500/10 cursor-pointer"
            title="Help: Demo Sources & Feeds"
          >
            <HelpCircle className="h-4 w-4" />
            <span className="hidden sm:inline">Demo Help</span>
          </Button>
        )}
      </SheetTrigger>

      <SheetContent
        side="right"
        className="flex flex-col h-full overflow-hidden p-0 sm:max-w-md md:max-w-lg lg:max-w-xl bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800"
      >
        {/* Drawer Header */}
        <SheetHeader className="p-6 pb-3 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-zinc-950 font-bold">
                <HelpCircle className="h-4 w-4" />
              </div>
              <div>
                <SheetTitle className="text-base font-bold font-mono">
                  Demo Hardware & Data Sources
                </SheetTitle>
                <SheetDescription className="text-xs text-zinc-500 dark:text-zinc-400">
                  Copy ready-to-stream URLs and commands into the Connect modal.
                </SheetDescription>
              </div>
            </div>
            <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/40 text-emerald-500 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Simulator :8090
            </Badge>
          </div>

          {/* Quick Search */}
          <div className="relative pt-1">
            <Search className="absolute left-2.5 top-3.5 h-3.5 w-3.5 text-zinc-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search cameras, sensor types, or endpoints..."
              className="h-8 pl-8 text-xs font-mono bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
            />
          </div>
        </SheetHeader>

        {/* Category Tabs & Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
            <TabsList className="grid grid-cols-4 w-full">
              <TabsTrigger value="cameras" className="text-xs gap-1 font-semibold">
                <Video className="h-3 w-3" />
                <span>Cameras</span>
              </TabsTrigger>
              <TabsTrigger value="sensors" className="text-xs gap-1 font-semibold">
                <Radio className="h-3 w-3" />
                <span>Sensors</span>
              </TabsTrigger>
              <TabsTrigger value="mqtt" className="text-xs gap-1 font-semibold">
                <Layers className="h-3 w-3" />
                <span>MQTT</span>
              </TabsTrigger>
              <TabsTrigger value="rest" className="text-xs gap-1 font-semibold">
                <Globe className="h-3 w-3" />
                <span>REST</span>
              </TabsTrigger>
            </TabsList>

            {/* Cameras Tab */}
            <TabsContent value="cameras" className="space-y-3.5 pt-3 text-xs">
              <div className="flex items-center justify-between text-zinc-500 text-[11px]">
                <span>All cameras stream live via HTTP MJPEG on port 8090.</span>
                <a
                  href="http://localhost:8090"
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-500 hover:underline flex items-center gap-1 font-mono text-[10px]"
                >
                  Open Dashboard <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>

              {filteredCameras.map((cam) => (
                <div
                  key={cam.id}
                  className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <Video className="h-3.5 w-3.5 text-amber-500" />
                        {cam.name}
                      </div>
                      <div className="text-[11px] text-zinc-500">{cam.description}</div>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px] shrink-0 border-zinc-300 dark:border-zinc-700">
                      {cam.resolution}
                    </Badge>
                  </div>

                  {/* URL Box */}
                  <div className="flex items-center justify-between gap-2 p-2 rounded bg-zinc-950 font-mono text-[11px] text-amber-400 border border-zinc-800">
                    <span className="truncate">{cam.url}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopy(cam.url, cam.id, `${cam.name} URL`)}
                      className="h-6 px-2 text-[10px] gap-1 text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                    >
                      {copiedKey === cam.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedKey === cam.id ? "Copied" : "Copy"}</span>
                    </Button>
                  </div>

                  {/* Tags */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {cam.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded text-[10px] bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-mono"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}

              {/* Local MP4 Files */}
              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px]">
                  Local Pre-Seeded MP4 Videos (Direct Server Paths)
                </div>
                <div className="space-y-1.5">
                  {localVideoFiles.map((v) => (
                    <div
                      key={v.path}
                      className="flex items-center justify-between p-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100/60 dark:bg-zinc-900/40 text-[11px] font-mono"
                    >
                      <div className="truncate mr-2">
                        <span className="text-zinc-800 dark:text-zinc-200 font-sans block">{v.name}</span>
                        <span className="text-zinc-400 text-[10px] truncate block">{v.path}</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy(v.path, v.path, "Video File Path")}
                        className="h-6 px-2 text-[10px] shrink-0 text-zinc-500 hover:text-amber-500 cursor-pointer"
                      >
                        {copiedKey === v.path ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>

            {/* Sensors Tab */}
            <TabsContent value="sensors" className="space-y-3.5 pt-3 text-xs">
              <div className="text-zinc-500 text-[11px]">
                Real-time pull feeds: Use <b>SSE Stream</b> for continuous push or <b>Latest JSON</b> for periodic polling.
              </div>

              {filteredSensors.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-amber-500" />
                        {s.name}
                      </div>
                      <div className="text-[11px] text-zinc-500">{s.description}</div>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px] text-amber-500 border-amber-500/30">
                      {s.unit}
                    </Badge>
                  </div>

                  <div className="text-[10px] font-mono text-zinc-400">
                    Typical Range: <span className="text-zinc-300 font-semibold">{s.typicalRange}</span>
                  </div>

                  {/* SSE Stream URL */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                      <span>SSE Stream (Server-Sent Events)</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy(s.sseUrl, `${s.id}-sse`, `${s.name} SSE Stream`)}
                        className="h-5 px-1.5 text-[10px] gap-1 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {copiedKey === `${s.id}-sse` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        <span>Copy</span>
                      </Button>
                    </div>
                    <div className="p-1.5 rounded bg-zinc-950 font-mono text-[11px] text-amber-400 truncate border border-zinc-800">
                      {s.sseUrl}
                    </div>
                  </div>

                  {/* JSON Polling URL */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                      <span>Polled JSON (Every 5s)</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy(s.jsonUrl, `${s.id}-json`, `${s.name} JSON Endpoint`)}
                        className="h-5 px-1.5 text-[10px] gap-1 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {copiedKey === `${s.id}-json` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        <span>Copy</span>
                      </Button>
                    </div>
                    <div className="p-1.5 rounded bg-zinc-950 font-mono text-[11px] text-zinc-300 truncate border border-zinc-800">
                      {s.jsonUrl}
                    </div>
                  </div>
                </div>
              ))}
            </TabsContent>

            {/* MQTT Tab */}
            <TabsContent value="mqtt" className="space-y-3.5 pt-3 text-xs">
              <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1">
                <div className="font-semibold text-zinc-800 dark:text-zinc-200">Local Mosquitto MQTT Broker</div>
                <div className="text-[11px] text-zinc-500 font-mono">
                  Broker Host: <b className="text-zinc-300">localhost:1883</b> • Protocol: MQTT v3.1.1
                </div>
              </div>

              {filteredMqtt.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">{m.name}</span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {m.type}
                    </Badge>
                  </div>

                  {/* Topic */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
                      <span>Ingestion Topic</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy(m.topic, `${m.id}-top`, "MQTT Topic")}
                        className="h-5 px-1.5 text-[10px] gap-1 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {copiedKey === `${m.id}-top` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        <span>Copy</span>
                      </Button>
                    </div>
                    <div className="p-1.5 rounded bg-zinc-950 font-mono text-[10px] text-amber-400 truncate border border-zinc-800">
                      {m.topic}
                    </div>
                  </div>

                  {/* Publish CLI Command */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
                      <span>Publish Test Reading (CLI)</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy(m.command, `${m.id}-cmd`, "MQTT Publish Command")}
                        className="h-5 px-1.5 text-[10px] gap-1 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {copiedKey === `${m.id}-cmd` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        <span>Copy CLI</span>
                      </Button>
                    </div>
                    <pre className="p-2 rounded bg-zinc-950 text-zinc-300 font-mono text-[10px] overflow-x-auto border border-zinc-800">
                      {m.command}
                    </pre>
                  </div>
                </div>
              ))}
            </TabsContent>

            {/* REST Tab */}
            <TabsContent value="rest" className="space-y-3 pt-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between font-semibold text-zinc-700 dark:text-zinc-300">
                  <span>Direct HTTP Telemetry Ingest</span>
                  <Badge variant="outline" className="font-mono text-[10px] text-amber-500 border-amber-500/30">
                    POST /api/v1/telemetry/ingest
                  </Badge>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Devices with cellular or WiFi connections can post raw readings directly into BuildTrack with the site API key.
                </p>
              </div>

              {/* cURL Box */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                  <span>Ready-To-Run cURL Test Snippet</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopy(restCurlExample, "rest-curl", "cURL Ingest Command")}
                    className="h-6 px-2 text-[11px] gap-1 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {copiedKey === "rest-curl" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>Copy Command</span>
                  </Button>
                </div>
                <pre className="p-3 rounded-lg bg-zinc-950 text-amber-400 font-mono text-[11px] overflow-x-auto border border-zinc-800">
                  {restCurlExample}
                </pre>
              </div>

              <div className="p-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] space-y-1.5">
                <div className="font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Quick Tips for Testing
                </div>
                <ul className="list-disc pl-4 space-y-1 text-zinc-500">
                  <li>Change <code className="font-mono text-zinc-300">"value"</code> to test threshold alarms (e.g., gas {">"} 25 ppm or dust {">"} 50 µg/m³).</li>
                  <li>In the <b>Connect Source</b> modal, click <b>Register Sensor</b> to generate a new persistent database UUID before publishing.</li>
                </ul>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Drawer Footer */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between">
          <div className="text-[11px] text-zinc-500 font-mono">
            Site ID: <span className="text-zinc-400">{activeSiteId.slice(0, 8)}...</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
            className="text-xs cursor-pointer border-zinc-300 dark:border-zinc-700"
          >
            Close Drawer
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

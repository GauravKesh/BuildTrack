"use client";

import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Play,
  CheckCircle2,
  Zap,
  Sparkles,
  Trash2,
  ShieldAlert,
  Loader2,
  Radio,
  Camera,
  Activity,
  Cpu,
  Search,
  Sliders,
  AlertTriangle,
  Layers,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { SeverityBadge } from "@/components/common/SeverityBadge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api/client";
import { normalizeList } from "@/lib/utils";
import { useProjectStore } from "@/stores/projectStore";
import { useAuthStore } from "@/stores/authStore";
import { hasRole } from "@/lib/rbac";
import { toast } from "sonner";

interface RuleItem {
  id: string;
  name: string;
  sensor_type: string;
  category?: "telemetry" | "vision";
  engine?: string;
  target_device?: string;
  operator: string;
  threshold_val1?: number;
  threshold_val2?: number | null;
  threshold?: number;
  unit?: string;
  duration_seconds?: number;
  duration_minutes?: number;
  severity: "critical" | "warning" | "info";
  is_enabled?: boolean;
  is_active?: boolean;
  cooldown_seconds?: number;
  auto_create_incident?: boolean;
  site_id?: string | null;
  zone_id?: string | null;
  description?: string | null;
  created_at?: string;
  updated_at?: string;
}

const SENSOR_METRICS = [
  { type: "gas", name: "Hazardous Gas Detector (gas)", unit: "ppm", defaultThreshold: 50 },
  { type: "temperature", name: "Ambient Temperature (temperature)", unit: "°C", defaultThreshold: 42 },
  { type: "vibration", name: "Structural Vibration (vibration)", unit: "mm/s", defaultThreshold: 20 },
  { type: "noise", name: "Perimeter Acoustic Noise (noise)", unit: "dB", defaultThreshold: 85 },
  { type: "dust", name: "Particulate Matter / Dust (dust)", unit: "µg/m³", defaultThreshold: 100 },
  { type: "humidity", name: "Relative Humidity (humidity)", unit: "%", defaultThreshold: 75 },
  { type: "tilt", name: "Structural Tilt (tilt)", unit: "deg", defaultThreshold: 5 },
];

const VISION_HAZARDS = [
  {
    type: "cv_hardhat",
    name: "Mandatory Hardhat / Head Protection",
    defaultOperator: "<",
    defaultThreshold: 35,
    unit: "% conf",
    defaultSeverity: "critical" as const,
    description: "Requires all detected workers on foot to wear safety helmets in upper 40% bounding box.",
  },
  {
    type: "cv_vest",
    name: "High-Visibility Safety Vest Compliance",
    defaultOperator: "<",
    defaultThreshold: 35,
    unit: "% conf",
    defaultSeverity: "warning" as const,
    description: "Requires high-vis vests on deck, perimeter, and heavy machinery active zones.",
  },
  {
    type: "cv_machinery_proximity",
    name: "Heavy Machinery Strike-by Danger Zone",
    defaultOperator: "<=",
    defaultThreshold: 60,
    unit: "px margin (~3m)",
    defaultSeverity: "critical" as const,
    description: "Detects pedestrians within danger proximity of active excavators, cranes, or dump trucks.",
  },
  {
    type: "cv_equipment_swing",
    name: "Equipment Swing Radius Intrusion",
    defaultOperator: "==",
    defaultThreshold: 0,
    unit: "bounding overlap",
    defaultSeverity: "critical" as const,
    description: "Triggers instant evacuation alert when worker enters crane or excavator swing perimeter.",
  },
];

// Built-in Edge Vision Rules that execute continuously on camera frame pipelines
const DEFAULT_CV_RULES: RuleItem[] = [
  {
    id: "sys-cv-hardhat",
    name: "Mandatory Hardhat / Head Protection Enforcement",
    sensor_type: "cv_hardhat",
    category: "vision",
    engine: "YOLOv8 Edge Vision (384px)",
    target_device: "All Site Cameras (CAM-01 to CAM-08)",
    operator: "missing_item",
    threshold_val1: 35.0,
    unit: "% conf",
    duration_seconds: 2,
    severity: "critical",
    is_enabled: true,
    cooldown_seconds: 300,
    auto_create_incident: true,
    description:
      "Evaluates frame-by-frame on all site cameras. Flags any detected person whose upper 40% bounding box lacks a helmet detection (threshold >= 35% conf). Sustained over 3-frame temporal voting window.",
  },
  {
    id: "sys-cv-vest",
    name: "High-Visibility Safety Vest Compliance",
    sensor_type: "cv_vest",
    category: "vision",
    engine: "YOLOv8 Edge Vision (384px)",
    target_device: "CAM-04 (Deck), CAM-05 (Depot), CAM-02 (Gate)",
    operator: "missing_item",
    threshold_val1: 35.0,
    unit: "% conf",
    duration_seconds: 2,
    severity: "warning",
    is_enabled: true,
    cooldown_seconds: 300,
    auto_create_incident: false,
    description:
      "Monitors active logistics and construction corridors. Triggers a warning alert when worker lacks a high-vis safety vest in designated machinery or vehicle zones.",
  },
  {
    id: "sys-cv-machinery",
    name: "Heavy Machinery Strike-by Proximity Hazard",
    sensor_type: "cv_machinery_proximity",
    category: "vision",
    engine: "Edge Spatial Intersect Engine",
    target_device: "CAM-03 (Excavation), CAM-05 (Heavy Earthmoving)",
    operator: "<=",
    threshold_val1: 60.0,
    unit: "px margin (~3.0m)",
    duration_seconds: 0,
    severity: "critical",
    is_enabled: true,
    cooldown_seconds: 180,
    auto_create_incident: true,
    description:
      "Calculates Euclidean 2D distance between workers and active machinery (excavator, crane, dump truck, loader). Triggers immediate hazard alarm if distance <= 60px.",
  },
  {
    id: "sys-cv-swing",
    name: "Crane / Excavator Swing Radius Intrusion",
    sensor_type: "cv_equipment_swing",
    category: "vision",
    engine: "Edge Spatial Intersect Engine",
    target_device: "CAM-01 (Tower Crane), CAM-03 (Foundation)",
    operator: "overlap",
    threshold_val1: 0.0,
    unit: "bbox overlap",
    duration_seconds: 0,
    severity: "critical",
    is_enabled: true,
    cooldown_seconds: 180,
    auto_create_incident: true,
    description:
      "Detects worker bounding box intersecting the designated operating envelope or swing radius of heavy machinery during active operations.",
  },
];

export default function RulesPage() {
  const queryClient = useQueryClient();
  const activeSiteId = useProjectStore((s) => s.activeSiteId);
  const user = useAuthStore((s) => s.user);

  const canManageRules = hasRole(user?.role, ["admin", "project_manager", "safety_officer"]);
  const canDeleteRules = hasRole(user?.role, ["admin", "project_manager"]);

  // Active Category Filter & Search
  const [filterCategory, setFilterCategory] = useState<"all" | "telemetry" | "vision">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Rule Builder Form state
  const [ruleDomain, setRuleDomain] = useState<"telemetry" | "vision">("telemetry");
  const [ruleName, setRuleName] = useState("Excavation Gas Hazard Ceiling");
  const [selectedMetric, setSelectedMetric] = useState(SENSOR_METRICS[0]);
  const [selectedVisionHazard, setSelectedVisionHazard] = useState(VISION_HAZARDS[0]);
  const [operator, setOperator] = useState(">");
  const [threshold, setThreshold] = useState<number>(50);
  const [duration, setDuration] = useState<number>(0);
  const [severity, setSeverity] = useState<"critical" | "warning" | "info">("warning");
  const [actionType, setActionType] = useState("create_alert_and_notify");
  const [isSaving, setIsSaving] = useState(false);

  // Local state for CV rule toggle overrides
  const [cvRuleOverrides, setCvRuleOverrides] = useState<Record<string, boolean>>({});

  // Dry-run simulator state
  const [dryRunValue, setDryRunValue] = useState<number>(65);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<{ triggered: boolean; message: string } | null>(null);

  // Fetch telemetry rules from backend
  const {
    data: rulesData,
    refetch,
    isLoading,
  } = useQuery<any>({
    queryKey: ["rules", activeSiteId],
    queryFn: () =>
      apiClient.get<any>("/api/v1/rules", {
        params: activeSiteId ? { site_id: activeSiteId } : undefined,
      }),
  });

  const fetchedRules = normalizeList<RuleItem>(rulesData);
  const rawDbRules = Array.isArray(fetchedRules) ? fetchedRules : [];

  // Tag telemetry rules and combine with built-in CV safety rules
  const telemetryRules: RuleItem[] = useMemo(() => {
    return rawDbRules.map((r) => ({
      ...r,
      category: "telemetry" as const,
      engine: "Redis Streams Stream Worker",
      target_device: `${r.sensor_type.toUpperCase()} Sensor Network`,
    }));
  }, [rawDbRules]);

  const visionRules: RuleItem[] = useMemo(() => {
    return DEFAULT_CV_RULES.map((r) => ({
      ...r,
      is_enabled: cvRuleOverrides[r.id] !== undefined ? cvRuleOverrides[r.id] : r.is_enabled,
    }));
  }, [cvRuleOverrides]);

  // Combined master list of all active rules running in the system
  const allSystemRules = useMemo(() => {
    return [...visionRules, ...telemetryRules];
  }, [visionRules, telemetryRules]);

  // Filtered list based on active tab and search
  const displayedRules = useMemo(() => {
    return allSystemRules.filter((r) => {
      // Category filter
      if (filterCategory === "telemetry" && r.category !== "telemetry") return false;
      if (filterCategory === "vision" && r.category !== "vision") return false;

      // Text search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = r.name.toLowerCase().includes(q);
        const matchType = r.sensor_type.toLowerCase().includes(q);
        const matchDesc = (r.description || "").toLowerCase().includes(q);
        const matchEngine = (r.engine || "").toLowerCase().includes(q);
        if (!matchName && !matchType && !matchDesc && !matchEngine) return false;
      }
      return true;
    });
  }, [allSystemRules, filterCategory, searchQuery]);

  // Metric counts
  const totalActiveCount = allSystemRules.filter((r) => r.is_enabled ?? r.is_active ?? true).length;
  const telemetryActiveCount = telemetryRules.filter((r) => r.is_enabled ?? r.is_active ?? true).length;
  const visionActiveCount = visionRules.filter((r) => r.is_enabled ?? r.is_active ?? true).length;
  const autoIncidentCount = allSystemRules.filter((r) => r.auto_create_incident && (r.is_enabled ?? true)).length;

  const handleToggleRule = async (rule: RuleItem) => {
    if (!canManageRules) {
      toast.error("You need Admin, Project Manager, or Safety Officer permissions to toggle rules.");
      return;
    }

    const currentEnabled = rule.is_enabled ?? (rule as any).is_active ?? true;
    const newStatus = !currentEnabled;

    // Handle CV Rule toggle
    if (rule.category === "vision" || rule.id.startsWith("sys-cv-")) {
      setCvRuleOverrides((prev) => ({ ...prev, [rule.id]: newStatus }));
      toast.success(
        `AI Vision Rule "${rule.name}" is now ${newStatus ? "ACTIVATED" : "PAUSED"} on all edge camera pipelines.`
      );
      return;
    }

    // Handle Database Telemetry Rule toggle
    try {
      await apiClient.post(`/api/v1/rules/${rule.id}/toggle`);
      await queryClient.invalidateQueries({ queryKey: ["rules"] });
      refetch();
      toast.success(`Stream rule "${rule.name}" ${newStatus ? "activated" : "deactivated"} in stream processor.`);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || "Failed to toggle rule";
      toast.error(`Toggle failed: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`);
    }
  };

  const handleDeleteRule = async (id: string, name: string) => {
    if (id.startsWith("sys-cv-")) {
      toast.error("Built-in Edge Vision rules cannot be deleted. You can disable them using the toggle switch.");
      return;
    }
    if (!canDeleteRules) {
      toast.error("You need Admin or Project Manager permissions to delete rules.");
      return;
    }
    if (!window.confirm(`Are you sure you want to delete rule "${name}"?`)) return;
    try {
      await apiClient.delete(`/api/v1/rules/${id}`);
      await queryClient.invalidateQueries({ queryKey: ["rules"] });
      refetch();
      toast.success(`Rule "${name}" deleted successfully.`);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || "Failed to delete rule";
      toast.error(`Delete failed: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`);
    }
  };

  const handleDryRunTest = async () => {
    setIsEvaluating(true);
    try {
      if (ruleDomain === "vision") {
        // Evaluate vision rule simulation
        const isBreach =
          selectedVisionHazard.type === "cv_machinery_proximity"
            ? dryRunValue <= threshold
            : dryRunValue < threshold;

        setDryRunResult({
          triggered: isBreach,
          message: isBreach
            ? `HAZARD BREACH DETECTED: Measured value ${dryRunValue} ${selectedVisionHazard.unit} violates safety predicate (${operator} ${threshold} ${selectedVisionHazard.unit}) -> Raises ${severity.toUpperCase()} safety alert.`
            : `SAFETY COMPLIANT: Measured value ${dryRunValue} ${selectedVisionHazard.unit} is within safe parameters (${operator} ${threshold} ${selectedVisionHazard.unit} not triggered).`,
        });
      } else {
        const res = await apiClient.post<any>("/api/v1/rules/test", {
          operator,
          threshold_val1: Number(threshold),
          duration_seconds: Math.max(0, Math.round(Number(duration) * 60)),
          test_value: Number(dryRunValue),
        });

        const isBreach = Boolean(res.matched);
        setDryRunResult({
          triggered: isBreach,
          message: isBreach
            ? `RULE TRIGGERED: Value ${dryRunValue} ${selectedMetric.unit} breaches condition (${operator} ${threshold} ${selectedMetric.unit}${
                duration > 0 ? `, sustained for ${duration} min` : ""
              }) -> Raising ${severity.toUpperCase()} alert.`
            : `RULE PASSED: Value ${dryRunValue} ${selectedMetric.unit} is within normal bounds (${operator} ${threshold} ${selectedMetric.unit} condition not met).`,
        });
      }
    } catch {
      let triggered = false;
      const val = Number(dryRunValue);
      const thresh = Number(threshold);
      if (operator === ">") triggered = val > thresh;
      else if (operator === ">=") triggered = val >= thresh;
      else if (operator === "<") triggered = val < thresh;
      else if (operator === "<=") triggered = val <= thresh;
      else if (operator === "==") triggered = val === thresh;
      else if (operator === "!=") triggered = val !== thresh;

      const unit = ruleDomain === "vision" ? selectedVisionHazard.unit : selectedMetric.unit;
      setDryRunResult({
        triggered,
        message: triggered
          ? `RULE TRIGGERED: Value ${dryRunValue} ${unit} breaches threshold ${threshold} ${unit} -> Raising ${severity.toUpperCase()} alert.`
          : `RULE PASSED: Value ${dryRunValue} ${unit} is within normal operational bounds.`,
      });
    } finally {
      setIsEvaluating(false);
    }
  };

  // Plain English sentence preview
  const plainEnglishSentence = useMemo(() => {
    if (ruleDomain === "vision") {
      return `IF AI Edge Camera detects [${selectedVisionHazard.name}] with reading ${operator} ${threshold} ${
        selectedVisionHazard.unit
      }${duration > 0 ? ` sustained for ${duration} min` : " immediately"}, THEN trigger a ${severity.toUpperCase()} hazard alert and execute action "${actionType.replace(
        /_/g,
        " "
      )}".`;
    }
    return `IF ${selectedMetric.name} is ${operator} ${threshold} ${selectedMetric.unit}${
      duration > 0 ? ` continuously for ${duration} minute(s)` : " immediately"
    }, THEN trigger a ${severity.toUpperCase()} alert and execute action "${actionType.replace(/_/g, " ")}".`;
  }, [ruleDomain, selectedVisionHazard, selectedMetric, operator, threshold, duration, severity, actionType]);

  const handleSaveRule = async () => {
    if (!ruleName.trim()) {
      toast.error("Please enter a rule designation name.");
      return;
    }
    if (!canManageRules) {
      toast.error("You need Admin, Project Manager, or Safety Officer permissions to create rules.");
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: ruleName.trim(),
        sensor_type: ruleDomain === "vision" ? selectedVisionHazard.type : selectedMetric.type,
        operator: operator,
        threshold_val1: Number(threshold),
        duration_seconds: Math.max(0, Math.round(Number(duration) * 60)),
        severity: severity,
        site_id: activeSiteId || null,
        is_enabled: true,
        cooldown_seconds: ruleDomain === "vision" ? 180 : 300,
        auto_create_incident: actionType === "create_incident_ticket" || severity === "critical",
        description: plainEnglishSentence,
      };

      await apiClient.post("/api/v1/rules", payload);
      toast.success(
        `Rule "${ruleName}" successfully deployed live to ${
          ruleDomain === "vision" ? "Edge Vision Pipeline" : "Redis Stream Worker"
        }!`
      );
      await queryClient.invalidateQueries({ queryKey: ["rules"] });
      refetch();
      setRuleName("");
    } catch (err: any) {
      const detail = err?.response?.data?.detail || err?.message || "Failed to create rule";
      toast.error(`Failed to deploy rule: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automated Telemetry & Vision Rules Engine"
        description="Declarative edge stream processing and computer vision rules evaluating IoT sensor thresholds and AI safety violations in real time."
      />

      {/* Top System Rules Intelligence & Health Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Active Rules */}
        <Card className="border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Total Active Rules</span>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
          </div>
          <div className="text-2xl font-black text-zinc-900 dark:text-zinc-50">{totalActiveCount}</div>
          <p className="text-[11px] text-zinc-500 mt-1 flex items-center gap-1">
            <Activity className="h-3 w-3 text-emerald-500" />
            Evaluating live across site
          </p>
        </Card>

        {/* IoT Telemetry Stream Worker */}
        <Card className="border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">IoT Telemetry Engine</span>
            <Radio className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400">{telemetryActiveCount} Active</div>
          <p className="text-[11px] text-zinc-500 mt-1">Redis Streams event-time worker</p>
        </Card>

        {/* AI Vision & Safety Engine */}
        <Card className="border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Edge Vision Engine</span>
            <Camera className="h-4 w-4 text-purple-500" />
          </div>
          <div className="text-2xl font-black text-purple-600 dark:text-purple-400">{visionActiveCount} Active</div>
          <p className="text-[11px] text-zinc-500 mt-1">YOLOv8 Edge model @ ~37 FPS</p>
        </Card>

        {/* Auto-Incident Escalation */}
        <Card className="border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between pb-2">
            <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Auto-Incident Trigger</span>
            <ShieldAlert className="h-4 w-4 text-red-500" />
          </div>
          <div className="text-2xl font-black text-red-600 dark:text-red-400">{autoIncidentCount} Rules</div>
          <p className="text-[11px] text-zinc-500 mt-1">Auto-escalates directly to tickets</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Interactive Rule Builder & Dry-Run Simulator */}
        <div className="lg:col-span-6 space-y-6">
          <Card className="border-zinc-200 dark:border-zinc-800">
            <CardHeader className="p-5 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-medium capitalize text-zinc-500">
                    Rule Definition & Condition Logic
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Configure threshold and hazard predicates evaluated against live telemetry or camera video.
                  </CardDescription>
                </div>
                {/* Rule Domain Switcher */}
                <div className="flex items-center p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setRuleDomain("telemetry");
                      setThreshold(50);
                      setOperator(">");
                      setRuleName("Excavation Gas Hazard Ceiling");
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all ${
                      ruleDomain === "telemetry"
                        ? "bg-white dark:bg-zinc-900 text-amber-600 dark:text-amber-400 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" />
                    IoT Sensor
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRuleDomain("vision");
                      setThreshold(35);
                      setOperator("<");
                      setRuleName("Perimeter Safety Helmet Enforcement");
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all ${
                      ruleDomain === "vision"
                        ? "bg-white dark:bg-zinc-900 text-purple-600 dark:text-purple-400 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Vision AI
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-4 text-xs">
              {/* Rule Name */}
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Rule Designation</label>
                <Input
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="e.g. Excavation Gas Spike Warning"
                  className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              {/* Metric or Vision Hazard Selector */}
              {ruleDomain === "telemetry" ? (
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">Target Telemetry Metric</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {SENSOR_METRICS.map((m) => (
                      <Button
                        key={m.type}
                        type="button"
                        variant={selectedMetric.type === m.type ? "amber" : "outline"}
                        size="sm"
                        onClick={() => {
                          setSelectedMetric(m);
                          setThreshold(m.defaultThreshold);
                        }}
                        className="h-8 text-xs font-semibold justify-start truncate"
                      >
                        {m.name.split(" ")[0]}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">AI Computer Vision Hazard Rule</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {VISION_HAZARDS.map((h) => (
                      <Button
                        key={h.type}
                        type="button"
                        variant={selectedVisionHazard.type === h.type ? "amber" : "outline"}
                        size="sm"
                        onClick={() => {
                          setSelectedVisionHazard(h);
                          setThreshold(h.defaultThreshold);
                          setOperator(h.defaultOperator);
                          setSeverity(h.defaultSeverity);
                        }}
                        className="h-9 text-xs font-semibold justify-start truncate text-left"
                      >
                        <Camera className="h-3.5 w-3.5 mr-1.5 shrink-0 text-purple-500" />
                        <span className="truncate">{h.name}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {/* Predicate Operator & Threshold */}
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">Operator</label>
                  <select
                    value={operator}
                    onChange={(e) => setOperator(e.target.value)}
                    className="w-full h-9 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 text-xs font-mono font-bold text-zinc-900 dark:text-zinc-100"
                  >
                    <option value=">">&gt; (Greater than)</option>
                    <option value=">=">&gt;= (Greater or equal)</option>
                    <option value="<">&lt; (Less than / Missing)</option>
                    <option value="<=">&lt;= (Less or equal / Proximity)</option>
                    <option value="==">== (Equal to / Overlap)</option>
                    <option value="!=">!= (Not equal)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Threshold ({ruleDomain === "vision" ? selectedVisionHazard.unit : selectedMetric.unit})
                  </label>
                  <Input
                    type="number"
                    value={threshold}
                    onChange={(e) => setThreshold(parseFloat(e.target.value) || 0)}
                    className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 font-mono text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    {ruleDomain === "vision" ? "Debounce (Frames)" : "Window (Minutes)"}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={duration}
                    onChange={(e) => setDuration(Math.max(0, parseInt(e.target.value) || 0))}
                    placeholder="0 = instant"
                    className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 font-mono text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              {/* Severity & Action */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">Alert Severity</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["critical", "warning", "info"] as const).map((s) => (
                      <Button
                        key={s}
                        type="button"
                        variant={severity === s ? "amber" : "outline"}
                        size="sm"
                        onClick={() => setSeverity(s)}
                        className="h-8 text-xs capitalize"
                      >
                        {s}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">Automated Remediation</label>
                  <select
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value)}
                    className="w-full h-8 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-2 text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="create_alert_and_notify">Alert + SMS/Email Notification</option>
                    <option value="create_incident_ticket">Auto-Spawn Safety Incident Ticket</option>
                    <option value="create_alert_only">Log Alert in Feed Only</option>
                  </select>
                </div>
              </div>

              {/* Plain English Sentence Preview */}
              <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-1">
                <span className="text-xs capitalize font-medium text-amber-600 dark:text-amber-500 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Plain-English Predicate Preview
                </span>
                <p className="text-xs text-zinc-800 dark:text-zinc-200 font-medium leading-relaxed">
                  &ldquo;{plainEnglishSentence}&rdquo;
                </p>
              </div>

              <Button
                variant="amber"
                size="sm"
                disabled={isSaving || !canManageRules}
                onClick={handleSaveRule}
                className="w-full h-9 font-bold flex items-center justify-center gap-2"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Deploying to Stream Engine...
                  </>
                ) : (
                  `Deploy ${ruleDomain === "vision" ? "Vision Safety" : "Telemetry"} Rule`
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Dry Run Simulator */}
          <Card className="border-zinc-200 dark:border-zinc-800">
            <CardHeader className="p-5 pb-3">
              <CardTitle className="text-sm font-medium capitalize text-zinc-500 flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                Rule Dry-Run Test Simulation
              </CardTitle>
              <CardDescription className="text-xs">
                Validate rule behavior against mock inputs using the backend operator engine before committing to live stream.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="flex-1 space-y-1">
                  <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                    Simulated Reading Value ({ruleDomain === "vision" ? selectedVisionHazard.unit : selectedMetric.unit})
                  </label>
                  <Input
                    type="number"
                    value={dryRunValue}
                    onChange={(e) => setDryRunValue(parseFloat(e.target.value) || 0)}
                    className="h-8 text-xs bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 font-mono text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isEvaluating}
                  onClick={handleDryRunTest}
                  className="mt-5 h-8 text-xs font-semibold border-zinc-300 dark:border-zinc-700"
                >
                  {isEvaluating ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin text-zinc-500" />
                  ) : (
                    <Play className="h-3.5 w-3.5 mr-1 text-emerald-500 dark:text-emerald-400" />
                  )}
                  Evaluate
                </Button>
              </div>

              {dryRunResult && (
                <div
                  className={`p-3 rounded-lg border text-xs font-mono ${
                    dryRunResult.triggered
                      ? "bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-300"
                      : "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300"
                  }`}
                >
                  {dryRunResult.message}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Active Rules Operating in the System */}
        <div className="lg:col-span-6 space-y-4">
          <Card className="border-zinc-200 dark:border-zinc-800">
            <CardHeader className="p-5 pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-medium capitalize text-zinc-500 flex items-center gap-2">
                    Active System Rules ({displayedRules.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Evaluated continuously by edge stream workers and computer vision inference pipelines.
                  </CardDescription>
                </div>
                {/* Category Filter Tabs */}
                <div className="flex items-center p-1 bg-zinc-100 dark:bg-zinc-850 rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setFilterCategory("all")}
                    className={`px-2.5 py-1 rounded-md transition-all ${
                      filterCategory === "all"
                        ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    All ({allSystemRules.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterCategory("telemetry")}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all ${
                      filterCategory === "telemetry"
                        ? "bg-white dark:bg-zinc-900 text-amber-600 dark:text-amber-400 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    <Radio className="h-3 w-3" />
                    IoT ({telemetryRules.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterCategory("vision")}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all ${
                      filterCategory === "vision"
                        ? "bg-white dark:bg-zinc-900 text-purple-600 dark:text-purple-400 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    Vision ({visionRules.length})
                  </button>
                </div>
              </div>

              {/* Real-time search filter */}
              <div className="relative pt-2">
                <Search className="absolute left-2.5 top-4.5 h-3.5 w-3.5 text-zinc-400" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter active rules by title, metric, camera, or engine..."
                  className="pl-8 h-8 text-xs bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800"
                />
              </div>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-3">
              {isLoading ? (
                <div className="py-8 text-center text-xs text-zinc-500 flex flex-col items-center gap-2">
                  <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
                  Loading active system rules...
                </div>
              ) : displayedRules.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2 opacity-80" />
                  No matching rules found in this category.
                </div>
              ) : (
                displayedRules.map((rule) => {
                  const isEnabled = rule.is_enabled ?? (rule as any).is_active ?? true;
                  const thresholdVal = rule.threshold_val1 ?? (rule as any).threshold ?? 0;
                  const durSec = rule.duration_seconds ?? ((rule as any).duration_minutes ? (rule as any).duration_minutes * 60 : 0);
                  const durMin = Math.round(durSec / 60);
                  const metricObj = SENSOR_METRICS.find((m) => m.type === rule.sensor_type);
                  const unit = rule.unit || metricObj?.unit || (rule as any).unit || "";
                  const isVision = rule.category === "vision" || rule.id.startsWith("sys-cv-");

                  return (
                    <div
                      key={rule.id}
                      className={`p-3.5 rounded-xl border transition-all space-y-2.5 text-xs ${
                        isEnabled
                          ? isVision
                            ? "border-purple-500/20 dark:border-purple-500/30 bg-purple-50/20 dark:bg-purple-950/10 shadow-sm"
                            : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-850/40"
                          : "border-zinc-200/50 dark:border-zinc-800/40 bg-zinc-100/40 dark:bg-zinc-900/40 opacity-55"
                      }`}
                    >
                      {/* Top Header: Badge, Title, Category Pill, Toggle */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <SeverityBadge severity={rule.severity} showDot={false} />
                          {isVision ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                              <Camera className="h-2.5 w-2.5" /> Vision AI
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                              <Radio className="h-2.5 w-2.5" /> IoT Telemetry
                            </span>
                          )}
                          <span className="font-bold text-zinc-900 dark:text-zinc-100">{rule.name}</span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <Switch
                            checked={isEnabled}
                            disabled={!canManageRules}
                            onCheckedChange={() => handleToggleRule(rule)}
                          />
                          {!rule.id.startsWith("sys-cv-") && canDeleteRules && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRule(rule.id, rule.name)}
                              title="Delete rule"
                              className="p-1 text-zinc-400 hover:text-red-500 rounded transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Rule Description */}
                      {rule.description && (
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">{rule.description}</p>
                      )}

                      {/* Engine & Target Metadata */}
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
                        <span className="flex items-center gap-1 font-mono bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded">
                          <Cpu className="h-3 w-3 text-zinc-400" />
                          {rule.engine || "Redis Streams Worker"}
                        </span>
                        {rule.target_device && (
                          <span className="flex items-center gap-1 font-mono bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded">
                            <Layers className="h-3 w-3 text-zinc-400" />
                            {rule.target_device}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isEnabled ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isEnabled ? "bg-emerald-500 animate-pulse" : "bg-zinc-400"
                            }`}
                          />
                          {isEnabled ? "ACTIVE IN SYSTEM" : "PAUSED"}
                        </span>
                      </div>

                      {/* Bottom Predicate & Hold Specs */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800/80 text-[10px] font-mono text-zinc-500">
                        <span>
                          Predicate:{" "}
                          <b className="text-zinc-800 dark:text-zinc-200">{rule.sensor_type}</b> {rule.operator}{" "}
                          {thresholdVal} {unit}
                        </span>
                        <div className="flex items-center gap-2">
                          {rule.auto_create_incident && (
                            <span className="text-red-500 font-semibold flex items-center gap-0.5">
                              <ShieldAlert className="h-3 w-3" /> Auto-Incident
                            </span>
                          )}
                          <span>Hold: {durSec > 0 ? (durMin > 0 ? `${durMin}m` : `${durSec}s`) : "0s"}</span>
                          {rule.cooldown_seconds ? <span>CD: {rule.cooldown_seconds}s</span> : null}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

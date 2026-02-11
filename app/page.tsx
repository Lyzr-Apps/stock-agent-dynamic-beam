"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { callAIAgent, extractText } from "@/lib/aiAgent";
import {
  useScheduler,
  cronToHuman,
  getSchedule,
  getScheduleLogs,
  type Schedule,
  type ExecutionLog,
} from "@/lib/scheduler";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  RiStockLine,
  RiMailLine,
  RiTimeLine,
  RiPlayCircleLine,
  RiPauseCircleLine,
  RiDeleteBinLine,
  RiAddLine,
  RiSettingsLine,
  RiRefreshLine,
  RiArrowUpLine,
  RiArrowDownLine,
  RiDashboardLine,
  RiHistoryLine,
  RiCheckLine,
  RiCloseLine,
  RiLoader4Line,
  RiArrowRightLine,
  RiCalendarLine,
  RiAlertLine,
  RiSendPlaneLine,
  RiEyeLine,
  RiEyeOffLine,
} from "react-icons/ri";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AGENT_ID = "698bc91f71cc26621aa010e2";
const SCHEDULE_ID = "698bc92cebe6fd87d1dcc0e8";

const LS_STOCKS = "sad_stocks";
const LS_EMAIL = "sad_email";
const LS_HISTORY = "sad_history";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AnalysisEntry {
  id: string;
  date: string;
  stocks: string[];
  content: string;
}

// ---------------------------------------------------------------------------
// Markdown Renderer
// ---------------------------------------------------------------------------

function renderMarkdown(md: string): React.ReactNode {
  if (!md) return null;
  const lines = md.split("\n");
  const elements: React.ReactNode[] = [];
  let listBuffer: string[] = [];
  let keyIdx = 0;

  const flushList = () => {
    if (listBuffer.length > 0) {
      elements.push(
        <ul
          key={`ul-${keyIdx++}`}
          className="list-disc list-inside space-y-0.5 text-sm text-foreground/80 my-1 pl-2"
        >
          {listBuffer.map((item, i) => (
            <li key={i}>{inlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      listBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (line.startsWith("### ")) {
      flushList();
      elements.push(
        <h3
          key={`h3-${keyIdx++}`}
          className="text-sm font-semibold text-accent mt-3 mb-1"
        >
          {inlineMarkdown(line.slice(4))}
        </h3>
      );
    } else if (line.startsWith("## ")) {
      flushList();
      elements.push(
        <h2
          key={`h2-${keyIdx++}`}
          className="text-base font-semibold text-primary mt-4 mb-1 border-b border-border pb-1"
        >
          {inlineMarkdown(line.slice(3))}
        </h2>
      );
    } else if (line.startsWith("# ")) {
      flushList();
      elements.push(
        <h1
          key={`h1-${keyIdx++}`}
          className="text-lg font-bold text-foreground mt-4 mb-2"
        >
          {inlineMarkdown(line.slice(2))}
        </h1>
      );
    } else if (/^[-*]\s/.test(line)) {
      listBuffer.push(line.replace(/^[-*]\s/, ""));
    } else if (/^\d+\.\s/.test(line)) {
      flushList();
      elements.push(
        <p
          key={`ol-${keyIdx++}`}
          className="text-sm text-foreground/80 pl-2 my-0.5"
        >
          {inlineMarkdown(line)}
        </p>
      );
    } else if (line.startsWith("---") || line.startsWith("***")) {
      flushList();
      elements.push(
        <Separator key={`sep-${keyIdx++}`} className="my-2 bg-border" />
      );
    } else if (line.trim() === "") {
      flushList();
      elements.push(<div key={`sp-${keyIdx++}`} className="h-1" />);
    } else {
      flushList();
      elements.push(
        <p key={`p-${keyIdx++}`} className="text-sm text-foreground/80 my-0.5">
          {inlineMarkdown(line)}
        </p>
      );
    }
  }
  flushList();
  return <>{elements}</>;
}

function inlineMarkdown(text: string): React.ReactNode {
  // Handle bold **text** and *italic*
  const parts: React.ReactNode[] = [];
  let remaining = text;
  let key = 0;
  while (remaining.length > 0) {
    const boldMatch = remaining.match(/\*\*(.+?)\*\*/);
    if (boldMatch && boldMatch.index !== undefined) {
      if (boldMatch.index > 0) {
        parts.push(
          <span key={key++}>{remaining.slice(0, boldMatch.index)}</span>
        );
      }
      parts.push(
        <strong key={key++} className="font-semibold text-foreground">
          {boldMatch[1]}
        </strong>
      );
      remaining = remaining.slice(boldMatch.index + boldMatch[0].length);
    } else {
      parts.push(<span key={key++}>{remaining}</span>);
      break;
    }
  }
  return <>{parts}</>;
}

function extractSentiment(
  content: string
): "BUY" | "HOLD" | "SELL" | "MIXED" {
  const upper = content.toUpperCase();
  const hasBuy = upper.includes("BUY");
  const hasSell = upper.includes("SELL");
  const hasHold = upper.includes("HOLD");
  if (hasBuy && !hasSell) return "BUY";
  if (hasSell && !hasBuy) return "SELL";
  if (hasHold && !hasBuy && !hasSell) return "HOLD";
  return "MIXED";
}

function sentimentColor(s: string) {
  switch (s) {
    case "BUY":
      return "text-green-400 bg-green-400/10 border-green-400/30";
    case "SELL":
      return "text-red-400 bg-red-400/10 border-red-400/30";
    case "HOLD":
      return "text-yellow-400 bg-yellow-400/10 border-yellow-400/30";
    default:
      return "text-blue-400 bg-blue-400/10 border-blue-400/30";
  }
}

function sentimentIcon(s: string) {
  switch (s) {
    case "BUY":
      return <RiArrowUpLine className="w-3.5 h-3.5" />;
    case "SELL":
      return <RiArrowDownLine className="w-3.5 h-3.5" />;
    default:
      return <RiArrowRightLine className="w-3.5 h-3.5" />;
  }
}

// ---------------------------------------------------------------------------
// Helper: format dates
// ---------------------------------------------------------------------------

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function timeAgo(iso: string): string {
  try {
    const now = Date.now();
    const then = new Date(iso).getTime();
    const diff = now - then;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  } catch {
    return "";
  }
}

function timeUntil(iso: string | null): string {
  if (!iso) return "N/A";
  try {
    const now = Date.now();
    const target = new Date(iso).getTime();
    const diff = target - now;
    if (diff < 0) return "overdue";
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `in ${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `in ${hrs}h ${mins % 60}m`;
    const days = Math.floor(hrs / 24);
    return `in ${days}d ${hrs % 24}h`;
  } catch {
    return "N/A";
  }
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export default function Home() {
  // ---- State ----
  const [stocks, setStocks] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  const [newStock, setNewStock] = useState("");
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisEntry[]>([]);
  const [currentAnalysis, setCurrentAnalysis] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [settingsEmail, setSettingsEmail] = useState("");
  const [settingsNewStock, setSettingsNewStock] = useState("");
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Schedule state
  const {
    schedules,
    loading: schedLoading,
    error: schedError,
    fetchSchedules,
    toggleSchedule,
    trigger,
  } = useScheduler();
  const [scheduleDetail, setScheduleDetail] = useState<Schedule | null>(null);
  const [scheduleLogs, setScheduleLogs] = useState<ExecutionLog[]>([]);
  const [schedToggling, setSchedToggling] = useState(false);
  const [schedMsg, setSchedMsg] = useState<string | null>(null);

  // ---- Derived ----
  const currentSchedule = useMemo(() => {
    if (!Array.isArray(schedules)) return null;
    return schedules.find((s) => s.id === SCHEDULE_ID) ?? scheduleDetail;
  }, [schedules, scheduleDetail]);

  const analysesThisMonth = useMemo(() => {
    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    if (!Array.isArray(analysisHistory)) return 0;
    return analysisHistory.filter((e) => {
      const d = new Date(e.date);
      return d.getMonth() === month && d.getFullYear() === year;
    }).length;
  }, [analysisHistory]);

  // ---- Load from localStorage ----
  useEffect(() => {
    try {
      const s = localStorage.getItem(LS_STOCKS);
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) setStocks(parsed);
      }
    } catch {}
    try {
      const e = localStorage.getItem(LS_EMAIL);
      if (e) {
        setEmail(e);
        setSettingsEmail(e);
      }
    } catch {}
    try {
      const h = localStorage.getItem(LS_HISTORY);
      if (h) {
        const parsed = JSON.parse(h);
        if (Array.isArray(parsed)) setAnalysisHistory(parsed);
      }
    } catch {}
  }, []);

  // ---- Persist to localStorage ----
  useEffect(() => {
    localStorage.setItem(LS_STOCKS, JSON.stringify(stocks));
  }, [stocks]);

  useEffect(() => {
    if (email) localStorage.setItem(LS_EMAIL, email);
  }, [email]);

  useEffect(() => {
    localStorage.setItem(LS_HISTORY, JSON.stringify(analysisHistory));
  }, [analysisHistory]);

  // ---- Fetch schedules on mount ----
  useEffect(() => {
    fetchSchedules({ agentId: AGENT_ID });
    fetchScheduleDetail();
    fetchScheduleLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchScheduleDetail = useCallback(async () => {
    const res = await getSchedule(SCHEDULE_ID);
    if (res.success && res.schedule) {
      setScheduleDetail(res.schedule);
    }
  }, []);

  const fetchScheduleLogs = useCallback(async () => {
    const res = await getScheduleLogs(SCHEDULE_ID, { limit: 10 });
    if (res.success && Array.isArray(res.executions)) {
      setScheduleLogs(res.executions);
    }
  }, []);

  // ---- Handlers ----
  const addStock = useCallback(
    (symbol: string) => {
      const s = symbol.trim().toUpperCase();
      if (!s) return;
      if (!/^[A-Z]{1,5}$/.test(s)) {
        setError("Invalid symbol. Use 1-5 uppercase letters (e.g. AAPL).");
        return;
      }
      if (stocks.includes(s)) {
        setError(`${s} is already in your portfolio.`);
        return;
      }
      setStocks((prev) => [...prev, s]);
      setError(null);
    },
    [stocks]
  );

  const removeStock = useCallback((symbol: string) => {
    setStocks((prev) => prev.filter((s) => s !== symbol));
  }, []);

  const runAnalysis = useCallback(async () => {
    if (stocks.length === 0) {
      setError("Add at least one stock symbol before running analysis.");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const emailPart = email
        ? ` Send the analysis report via email to ${email}.`
        : "";
      const message = `Analyze the following stocks and provide comprehensive analysis with buy/hold/sell recommendations for each: ${stocks.join(", ")}.${emailPart}`;
      const response = await callAIAgent(message, AGENT_ID);

      if (!response.success) {
        setError(response.error || "Analysis request failed.");
        return;
      }

      const text = extractText(response.response);
      if (!text) {
        setError("Empty response received from agent.");
        return;
      }

      const entry: AnalysisEntry = {
        id: Date.now().toString(),
        date: new Date().toISOString(),
        stocks: [...stocks],
        content: text,
      };
      setCurrentAnalysis(text);
      setAnalysisHistory((prev) => [entry, ...prev]);
      setSuccessMsg("Analysis completed successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setLoading(false);
    }
  }, [stocks, email]);

  const handleToggleSchedule = useCallback(async () => {
    if (!currentSchedule) return;
    setSchedToggling(true);
    setSchedMsg(null);
    const result = await toggleSchedule(currentSchedule);
    if (result.success) {
      setSchedMsg(
        currentSchedule.is_active
          ? "Schedule paused."
          : "Schedule resumed."
      );
      await fetchSchedules({ agentId: AGENT_ID });
      await fetchScheduleDetail();
    } else {
      setSchedMsg(result.error || "Failed to toggle schedule.");
    }
    setSchedToggling(false);
  }, [currentSchedule, toggleSchedule, fetchSchedules, fetchScheduleDetail]);

  const handleTriggerNow = useCallback(async () => {
    setSchedMsg(null);
    const result = await trigger(SCHEDULE_ID);
    if (result.success) {
      setSchedMsg("Schedule triggered. Analysis will run shortly.");
    } else {
      setSchedMsg(result.error || "Failed to trigger schedule.");
    }
  }, [trigger]);

  const saveSettings = useCallback(() => {
    if (settingsEmail) {
      setEmail(settingsEmail);
      localStorage.setItem(LS_EMAIL, settingsEmail);
    }
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 3000);
  }, [settingsEmail]);

  const clearError = useCallback(() => setError(null), []);
  const clearSuccess = useCallback(() => setSuccessMsg(null), []);

  // ---- Render ----
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ================================================================ */}
      {/* FIXED HEADER */}
      {/* ================================================================ */}
      <header className="sticky top-0 z-50 w-full border-b border-border bg-card/90 backdrop-blur supports-[backdrop-filter]:bg-card/60">
        <div className="max-w-[1440px] mx-auto flex h-12 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <RiStockLine className="w-5 h-5 text-primary" />
            <h1 className="text-base font-semibold tracking-tight">
              Stock Analysis Dashboard
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="text-xs border-accent/40 text-accent gap-1"
            >
              <RiTimeLine className="w-3 h-3" />
              {currentSchedule?.is_active ? "Active" : "Paused"}
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setActiveTab("settings")}
            >
              <RiSettingsLine className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* ================================================================ */}
      {/* MAIN CONTENT */}
      {/* ================================================================ */}
      <main className="max-w-[1440px] mx-auto px-4 py-3">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-3 bg-secondary/60">
            <TabsTrigger value="dashboard" className="gap-1.5 text-xs">
              <RiDashboardLine className="w-3.5 h-3.5" />
              Dashboard
            </TabsTrigger>
            <TabsTrigger value="settings" className="gap-1.5 text-xs">
              <RiSettingsLine className="w-3.5 h-3.5" />
              Settings
            </TabsTrigger>
          </TabsList>

          {/* ============================================================ */}
          {/* DASHBOARD TAB */}
          {/* ============================================================ */}
          <TabsContent value="dashboard">
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-3">
              {/* ---- MAIN COLUMN ---- */}
              <div className="space-y-3">
                {/* Portfolio Header */}
                <Card className="border border-border bg-card p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">
                        Portfolio Overview
                      </p>
                      <p className="text-xl font-bold mt-0.5">
                        {stocks.length}{" "}
                        <span className="text-sm font-normal text-muted-foreground">
                          stocks tracked
                        </span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">
                        Last Analysis
                      </p>
                      <p className="text-xs text-foreground/70 mt-0.5">
                        {Array.isArray(analysisHistory) &&
                        analysisHistory.length > 0
                          ? timeAgo(analysisHistory[0].date)
                          : "No analyses yet"}
                      </p>
                    </div>
                  </div>
                </Card>

                {/* Stock Chips + Quick Add */}
                <Card className="border border-border bg-card p-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">
                      Tracked Symbols
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Input
                        placeholder="AAPL"
                        value={newStock}
                        onChange={(e) =>
                          setNewStock(e.target.value.toUpperCase())
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            addStock(newStock);
                            setNewStock("");
                          }
                        }}
                        className="h-7 w-20 text-xs bg-input border-border"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          addStock(newStock);
                          setNewStock("");
                        }}
                      >
                        <RiAddLine className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stocks.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No stocks added. Add symbols above to get started.
                      </p>
                    )}
                    {stocks.map((symbol) => (
                      <Badge
                        key={symbol}
                        variant="secondary"
                        className="gap-1 pl-2.5 pr-1 py-0.5 text-xs font-medium"
                      >
                        {symbol}
                        <button
                          onClick={() => removeStock(symbol)}
                          className="ml-0.5 hover:bg-destructive/20 rounded-sm p-0.5 transition-colors"
                        >
                          <RiCloseLine className="w-3 h-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </Card>

                {/* Run Analysis */}
                <div className="flex items-center gap-2">
                  <Button
                    onClick={runAnalysis}
                    disabled={loading || stocks.length === 0}
                    className="gap-1.5 text-xs h-8 bg-primary hover:bg-primary/90"
                  >
                    {loading ? (
                      <RiLoader4Line className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RiPlayCircleLine className="w-3.5 h-3.5" />
                    )}
                    {loading ? "Analyzing..." : "Run Analysis Now"}
                  </Button>
                  {email && (
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <RiMailLine className="w-3 h-3" />
                      Results will be emailed to {email}
                    </span>
                  )}
                </div>

                {/* Inline Messages */}
                {error && (
                  <div className="flex items-center gap-2 p-2 rounded bg-destructive/10 border border-destructive/30 text-destructive text-xs">
                    <RiAlertLine className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="flex-1">{error}</span>
                    <button onClick={clearError}>
                      <RiCloseLine className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {successMsg && (
                  <div className="flex items-center gap-2 p-2 rounded bg-accent/10 border border-accent/30 text-accent text-xs">
                    <RiCheckLine className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="flex-1">{successMsg}</span>
                    <button onClick={clearSuccess}>
                      <RiCloseLine className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Current Analysis Result */}
                {currentAnalysis && (
                  <Card className="border border-border bg-card p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-semibold">
                          Latest Analysis
                        </h2>
                        <Badge
                          className={cn(
                            "text-[10px] px-1.5 py-0 border",
                            sentimentColor(extractSentiment(currentAnalysis))
                          )}
                        >
                          {sentimentIcon(extractSentiment(currentAnalysis))}
                          {extractSentiment(currentAnalysis)}
                        </Badge>
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {Array.isArray(analysisHistory) &&
                        analysisHistory.length > 0
                          ? formatDate(analysisHistory[0].date)
                          : ""}
                      </span>
                    </div>
                    <ScrollArea className="max-h-[460px]">
                      <div className="pr-3">
                        {renderMarkdown(currentAnalysis)}
                      </div>
                    </ScrollArea>
                  </Card>
                )}

                {/* Loading skeleton */}
                {loading && !currentAnalysis && (
                  <Card className="border border-border bg-card p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <RiLoader4Line className="w-4 h-4 animate-spin text-primary" />
                      <p className="text-sm font-medium">
                        Running analysis on {stocks.join(", ")}...
                      </p>
                    </div>
                    <div className="space-y-2">
                      {[1, 2, 3, 4].map((i) => (
                        <div
                          key={i}
                          className="h-3 bg-muted rounded animate-pulse"
                          style={{ width: `${85 - i * 12}%` }}
                        />
                      ))}
                    </div>
                  </Card>
                )}

                {/* Analysis History */}
                <Card className="border border-border bg-card p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <RiHistoryLine className="w-3.5 h-3.5 text-muted-foreground" />
                    <h2 className="text-sm font-semibold">Analysis History</h2>
                    <Badge variant="outline" className="text-[10px] ml-auto">
                      {Array.isArray(analysisHistory)
                        ? analysisHistory.length
                        : 0}{" "}
                      total
                    </Badge>
                  </div>
                  {(!Array.isArray(analysisHistory) ||
                    analysisHistory.length === 0) && (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      No analysis history yet. Run your first analysis above.
                    </p>
                  )}
                  {Array.isArray(analysisHistory) &&
                    analysisHistory.length > 0 && (
                      <div className="space-y-1.5">
                        {analysisHistory.map((entry) => {
                          const isExpanded = expandedEntryId === entry.id;
                          const sentiment = extractSentiment(entry.content);
                          return (
                            <div
                              key={entry.id}
                              className="border border-border rounded bg-secondary/30"
                            >
                              <button
                                onClick={() =>
                                  setExpandedEntryId(
                                    isExpanded ? null : entry.id
                                  )
                                }
                                className="w-full flex items-center justify-between p-2 text-left hover:bg-secondary/50 transition-colors rounded"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Badge
                                    className={cn(
                                      "text-[10px] px-1.5 py-0 border flex-shrink-0",
                                      sentimentColor(sentiment)
                                    )}
                                  >
                                    {sentimentIcon(sentiment)}
                                    {sentiment}
                                  </Badge>
                                  <span className="text-xs text-foreground/70 truncate">
                                    {Array.isArray(entry.stocks)
                                      ? entry.stocks.join(", ")
                                      : ""}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="text-[10px] text-muted-foreground">
                                    {timeAgo(entry.date)}
                                  </span>
                                  {isExpanded ? (
                                    <RiEyeOffLine className="w-3 h-3 text-muted-foreground" />
                                  ) : (
                                    <RiEyeLine className="w-3 h-3 text-muted-foreground" />
                                  )}
                                </div>
                              </button>
                              {isExpanded && (
                                <div className="px-3 pb-3 border-t border-border">
                                  <div className="pt-2 text-xs text-muted-foreground mb-1">
                                    {formatDate(entry.date)}
                                  </div>
                                  <ScrollArea className="max-h-[320px]">
                                    <div className="pr-3">
                                      {renderMarkdown(entry.content)}
                                    </div>
                                  </ScrollArea>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                </Card>
              </div>

              {/* ---- SIDEBAR ---- */}
              <div className="space-y-3">
                {/* Schedule Status */}
                <Card className="border border-border bg-card p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <RiCalendarLine className="w-3.5 h-3.5 text-primary" />
                    <h3 className="text-sm font-semibold">Schedule</h3>
                  </div>
                  {schedLoading && !currentSchedule && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                      <RiLoader4Line className="w-3 h-3 animate-spin" />
                      Loading schedule...
                    </div>
                  )}
                  {currentSchedule && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          Status
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] border",
                            currentSchedule.is_active
                              ? "text-accent border-accent/30"
                              : "text-yellow-400 border-yellow-400/30"
                          )}
                        >
                          {currentSchedule.is_active ? "Active" : "Paused"}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          Frequency
                        </span>
                        <span className="text-xs text-foreground/80">
                          {cronToHuman(currentSchedule.cron_expression)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          Timezone
                        </span>
                        <span className="text-xs text-foreground/80">
                          {currentSchedule.timezone}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          Next Run
                        </span>
                        <span className="text-xs text-primary font-medium">
                          {timeUntil(currentSchedule.next_run_time)}
                        </span>
                      </div>
                      {currentSchedule.last_run_at && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">
                            Last Run
                          </span>
                          <span className="text-xs text-foreground/70">
                            {timeAgo(currentSchedule.last_run_at)}
                          </span>
                        </div>
                      )}
                      <Separator className="bg-border" />
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          {currentSchedule.is_active ? "Pause" : "Resume"}{" "}
                          Schedule
                        </span>
                        <Switch
                          checked={currentSchedule.is_active}
                          onCheckedChange={handleToggleSchedule}
                          disabled={schedToggling}
                        />
                      </div>
                    </div>
                  )}
                  {schedMsg && (
                    <p className="text-[10px] text-accent mt-1.5">{schedMsg}</p>
                  )}
                  {schedError && (
                    <p className="text-[10px] text-destructive mt-1.5">
                      {schedError}
                    </p>
                  )}
                </Card>

                {/* Quick Stats */}
                <Card className="border border-border bg-card p-3">
                  <h3 className="text-sm font-semibold mb-2">Quick Stats</h3>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        Analyses this month
                      </span>
                      <span className="text-sm font-bold text-primary">
                        {analysesThisMonth}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        Total analyses
                      </span>
                      <span className="text-sm font-bold">
                        {Array.isArray(analysisHistory)
                          ? analysisHistory.length
                          : 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        Tracked stocks
                      </span>
                      <span className="text-sm font-bold">
                        {stocks.length}
                      </span>
                    </div>
                    {email && (
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          Email reports
                        </span>
                        <Badge
                          variant="outline"
                          className="text-[10px] text-accent border-accent/30"
                        >
                          Enabled
                        </Badge>
                      </div>
                    )}
                  </div>
                </Card>

                {/* Quick Actions */}
                <Card className="border border-border bg-card p-3">
                  <h3 className="text-sm font-semibold mb-2">Quick Actions</h3>
                  <div className="space-y-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-start gap-2 text-xs h-8"
                      onClick={runAnalysis}
                      disabled={loading || stocks.length === 0}
                    >
                      {loading ? (
                        <RiLoader4Line className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RiPlayCircleLine className="w-3.5 h-3.5 text-primary" />
                      )}
                      Run Analysis Now
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-start gap-2 text-xs h-8"
                      onClick={handleTriggerNow}
                      disabled={schedLoading}
                    >
                      <RiSendPlaneLine className="w-3.5 h-3.5 text-accent" />
                      Trigger Scheduled Run
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-start gap-2 text-xs h-8"
                      onClick={async () => {
                        await fetchSchedules({ agentId: AGENT_ID });
                        await fetchScheduleDetail();
                        await fetchScheduleLogs();
                        setSchedMsg("Refreshed.");
                      }}
                    >
                      <RiRefreshLine className="w-3.5 h-3.5 text-muted-foreground" />
                      Refresh Schedule Info
                    </Button>
                  </div>
                </Card>

                {/* Run History (from scheduler logs) */}
                <Card className="border border-border bg-card p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <RiHistoryLine className="w-3.5 h-3.5 text-muted-foreground" />
                    <h3 className="text-sm font-semibold">
                      Scheduled Run History
                    </h3>
                  </div>
                  {(!Array.isArray(scheduleLogs) ||
                    scheduleLogs.length === 0) && (
                    <p className="text-xs text-muted-foreground text-center py-3">
                      No scheduled run logs found.
                    </p>
                  )}
                  {Array.isArray(scheduleLogs) && scheduleLogs.length > 0 && (
                    <div className="space-y-1">
                      {scheduleLogs.slice(0, 5).map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between p-1.5 rounded bg-secondary/30 border border-border"
                        >
                          <div className="flex items-center gap-1.5">
                            {log.success ? (
                              <RiCheckLine className="w-3 h-3 text-accent" />
                            ) : (
                              <RiCloseLine className="w-3 h-3 text-destructive" />
                            )}
                            <span className="text-[10px] text-foreground/70">
                              {formatDate(log.executed_at)}
                            </span>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] py-0 border",
                              log.success
                                ? "text-accent border-accent/30"
                                : "text-destructive border-destructive/30"
                            )}
                          >
                            {log.success ? "OK" : "Failed"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          </TabsContent>

          {/* ============================================================ */}
          {/* SETTINGS TAB */}
          {/* ============================================================ */}
          <TabsContent value="settings">
            <div className="max-w-2xl space-y-4">
              {/* Stock Portfolio Management */}
              <Card className="border border-border bg-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <RiStockLine className="w-4 h-4 text-primary" />
                  <h2 className="text-sm font-semibold">
                    Stock Portfolio Management
                  </h2>
                </div>
                <div className="flex items-center gap-2 mb-3">
                  <Input
                    placeholder="Enter stock symbol (e.g. MSFT)"
                    value={settingsNewStock}
                    onChange={(e) =>
                      setSettingsNewStock(e.target.value.toUpperCase())
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        addStock(settingsNewStock);
                        setSettingsNewStock("");
                      }
                    }}
                    className="h-8 text-xs bg-input border-border flex-1"
                  />
                  <Button
                    size="sm"
                    className="h-8 gap-1 text-xs"
                    onClick={() => {
                      addStock(settingsNewStock);
                      setSettingsNewStock("");
                    }}
                  >
                    <RiAddLine className="w-3.5 h-3.5" />
                    Add
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {stocks.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No stocks in portfolio.
                    </p>
                  )}
                  {stocks.map((symbol) => (
                    <Badge
                      key={symbol}
                      variant="secondary"
                      className="gap-1.5 pl-2.5 pr-1 py-1 text-xs"
                    >
                      {symbol}
                      <button
                        onClick={() => removeStock(symbol)}
                        className="hover:bg-destructive/20 rounded-sm p-0.5 transition-colors"
                        title={`Remove ${symbol}`}
                      >
                        <RiDeleteBinLine className="w-3 h-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </Card>

              {/* Email Configuration */}
              <Card className="border border-border bg-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <RiMailLine className="w-4 h-4 text-primary" />
                  <h2 className="text-sm font-semibold">
                    Email Configuration
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground mb-2">
                  Analysis reports will be sent to this email address via Gmail.
                </p>
                <Input
                  type="email"
                  placeholder="your-email@example.com"
                  value={settingsEmail}
                  onChange={(e) => setSettingsEmail(e.target.value)}
                  className="h-8 text-xs bg-input border-border"
                />
                {email && (
                  <p className="text-[10px] text-muted-foreground mt-1.5">
                    Current: {email}
                  </p>
                )}
              </Card>

              {/* Schedule Settings */}
              <Card className="border border-border bg-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <RiCalendarLine className="w-4 h-4 text-primary" />
                  <h2 className="text-sm font-semibold">Schedule Settings</h2>
                </div>
                {currentSchedule ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="space-y-0.5">
                        <span className="text-muted-foreground">Cron</span>
                        <p className="font-mono text-foreground/80">
                          {currentSchedule.cron_expression}
                        </p>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-muted-foreground">
                          Human-readable
                        </span>
                        <p className="text-foreground/80">
                          {cronToHuman(currentSchedule.cron_expression)}
                        </p>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-muted-foreground">Timezone</span>
                        <p className="text-foreground/80">
                          {currentSchedule.timezone}
                        </p>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-muted-foreground">Next Run</span>
                        <p className="text-primary font-medium">
                          {currentSchedule.next_run_time
                            ? formatDate(currentSchedule.next_run_time)
                            : "N/A"}
                        </p>
                      </div>
                    </div>
                    <Separator className="bg-border" />
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium">
                          {currentSchedule.is_active
                            ? "Schedule is active"
                            : "Schedule is paused"}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Toggle to{" "}
                          {currentSchedule.is_active ? "pause" : "resume"} the
                          automated daily analysis.
                        </p>
                      </div>
                      <Switch
                        checked={currentSchedule.is_active}
                        onCheckedChange={handleToggleSchedule}
                        disabled={schedToggling}
                      />
                    </div>
                    {schedMsg && (
                      <p className="text-[10px] text-accent">{schedMsg}</p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                    <RiLoader4Line className="w-3 h-3 animate-spin" />
                    Loading schedule information...
                  </div>
                )}
              </Card>

              {/* Save Button */}
              <div className="flex items-center gap-3">
                <Button
                  onClick={saveSettings}
                  className="gap-1.5 text-xs h-8 bg-primary hover:bg-primary/90"
                >
                  <RiCheckLine className="w-3.5 h-3.5" />
                  Save Settings
                </Button>
                {settingsSaved && (
                  <span className="text-xs text-accent flex items-center gap-1">
                    <RiCheckLine className="w-3.5 h-3.5" />
                    Settings saved successfully.
                  </span>
                )}
              </div>

              {/* Error display */}
              {error && (
                <div className="flex items-center gap-2 p-2 rounded bg-destructive/10 border border-destructive/30 text-destructive text-xs">
                  <RiAlertLine className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="flex-1">{error}</span>
                  <button onClick={clearError}>
                    <RiCloseLine className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

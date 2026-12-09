"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import type { AppNotification } from "@/lib/types";

interface GlobalNotificationBarProps {
  refreshSignal: number;
  onNavigate: (alert: AppNotification) => void;
}

export function GlobalNotificationBar({
  refreshSignal,
  onNavigate,
}: GlobalNotificationBarProps) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [snoozedCount, setSnoozedCount] = useState(0);
  const [idx, setIdx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadAlerts = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setSnoozedCount(data.snoozedCount || 0);
        setIdx(0);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAlerts();
    const timer = setInterval(loadAlerts, 60_000);
    return () => clearInterval(timer);
  }, [loadAlerts, refreshSignal]);

  async function handleSnooze(alertKey: string) {
    await fetch("/api/notifications/snooze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alert_key: alertKey, hours: 2 }),
    });
    await loadAlerts();
  }

  async function handleUnsnoozeAndRefresh() {
    setRefreshing(true);
    await fetch("/api/notifications/snooze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_all" }),
    });
    await loadAlerts();
  }

  const current = notifications[idx % Math.max(1, notifications.length)] || null;

  const barStyle = !current
    ? "border-[#e5e0d8] bg-white text-[#525866]"
    : current.severity === "urgent"
    ? "border-rose-200 bg-rose-50 text-rose-950"
    : current.severity === "warning"
    ? "border-amber-200 bg-amber-50 text-amber-950"
    : current.severity === "success"
    ? "border-emerald-200 bg-emerald-50 text-emerald-950"
    : "border-sky-200 bg-sky-50/80 text-sky-950";

  return (
    <div
      className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-xs shadow-xs transition ${barStyle}`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {current?.severity === "urgent" || current?.severity === "warning" ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#9b1c24]" />
        ) : current?.severity === "success" ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        ) : (
          <Bell className="h-4 w-4 shrink-0 text-sky-700" />
        )}

        {current ? (
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-bold">{current.title}</span>
              <span className="truncate text-[11px] opacity-80">{current.detail}</span>
            </div>
          </div>
        ) : (
          <span className="text-xs font-medium">
            All caught up! No urgent classes, overdue mistakes, or deadlines right now.
            {snoozedCount > 0 ? ` (${snoozedCount} snoozed)` : ""}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {notifications.length > 1 && (
          <div className="inline-flex items-center rounded-lg border border-black/10 bg-white/70 px-1 py-0.5 font-mono text-[10px]">
            <button
              type="button"
              onClick={() =>
                setIdx((p) => (p - 1 + notifications.length) % notifications.length)
              }
              className="p-0.5 hover:text-[#9b1c24]"
              aria-label="Previous alert"
            >
              <ChevronLeft className="h-3 w-3" />
            </button>
            <span className="px-1">
              {(idx % notifications.length) + 1}/{notifications.length}
            </span>
            <button
              type="button"
              onClick={() => setIdx((p) => (p + 1) % notifications.length)}
              className="p-0.5 hover:text-[#9b1c24]"
              aria-label="Next alert"
            >
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        )}

        {current && (
          <>
            <button
              type="button"
              onClick={() => onNavigate(current)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#14171f] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-black"
            >
              Jump <ArrowRight className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => handleSnooze(current.key)}
              title="Snooze this alert for 2 hours"
              className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white/80 px-2 py-1 text-[11px] font-semibold hover:bg-white"
            >
              <BellOff className="h-3 w-3" />
              <span className="hidden sm:inline">Snooze</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={snoozedCount > 0 && !current ? handleUnsnoozeAndRefresh : loadAlerts}
          title={
            snoozedCount > 0 && !current
              ? "Restore snoozed alerts & refresh"
              : "Refresh notifications"
          }
          className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white/80 px-2 py-1 text-[11px] font-semibold hover:bg-white"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
          {snoozedCount > 0 && !current && <span className="text-[10px]">Restore</span>}
        </button>
      </div>
    </div>
  );
}

import { Injectable, inject, signal } from "@angular/core";
import { AuthStore } from "@iam/application/auth.store";

/**
 * Event names from the Web Tracking Plan (report section 8.2.8).
 * `landing_cta_clicked` is tracked by the Landing Page, not here.
 */
export type WebAnalyticsEvent =
  | "sign_in_succeeded"
  | "sbar_form_opened"
  | "sbar_submitted"
  | "vital_signs_form_opened"
  | "vital_signs_submitted"
  | "patient_monitoring_opened"
  | "info_found"
  | "audit_log_viewed"
  | "alert_list_viewed"
  | "alert_first_opened"
  | "alert_attended"
  | "monitoring_trend_param_selected"
  | "monitoring_trend_range_selected";

export type AnalyticsValue = string | number | boolean | null;

export interface AnalyticsRecord {
  event: WebAnalyticsEvent;
  channel: "web";
  role: string;
  session_id: string;
  timestamp: string;
  properties: Record<string, AnalyticsValue>;
}

export const ANALYTICS_STORAGE_KEY = "nurse-pulse-analytics-events";
export const ANALYTICS_BUFFER_LIMIT = 1000;

/** Property names that could identify a patient or a person: never stored. */
const FORBIDDEN_PROPERTY = /name|document|dni|email|phone|diagnosis|patient_?id|address/i;

/**
 * Pseudonymous patient reference (8.2.8 privacy rule): a stable, non-reversible tag for
 * the session's analysis, never the database id or any personal data.
 */
export function toPatientRef(patientId: string | number): string {
  let hash = 0x811c9dc5;
  for (const char of `np-${patientId}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `p_${hash.toString(36)}`;
}

/**
 * Minimal product-analytics layer for the experiments (WEB-09).
 * NursePulse has no analytics vendor yet, so events are kept in a local buffer that the
 * experiment facilitator exports as JSON (window.nursePulseAnalytics.export()). A vendor
 * sink can be added later in `deliver()` without touching the call sites.
 */
@Injectable({ providedIn: "root" })
export class AnalyticsService {
  private readonly authStore = inject(AuthStore);
  private readonly sessionId = this.createSessionId();
  private readonly _events = signal<AnalyticsRecord[]>(this.readBuffer());
  readonly events = this._events.asReadonly();

  constructor() {
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>)["nursePulseAnalytics"] = {
        export: () => this.exportJson(),
        clear: () => this.clear(),
        events: () => this._events(),
      };
    }
  }

  track(event: WebAnalyticsEvent, properties: Record<string, AnalyticsValue> = {}): void {
    const record: AnalyticsRecord = {
      event,
      channel: "web",
      role: this.authStore.user()?.primaryRole ?? "anonymous",
      session_id: this.sessionId,
      timestamp: new Date().toISOString(),
      properties: this.sanitize(properties),
    };
    this._events.update((list) => [...list, record].slice(-ANALYTICS_BUFFER_LIMIT));
    this.persist();
    this.deliver(record);
  }

  exportJson(): string {
    return JSON.stringify(this._events(), null, 2);
  }

  clear(): void {
    this._events.set([]);
    this.persist();
  }

  private sanitize(properties: Record<string, AnalyticsValue>): Record<string, AnalyticsValue> {
    const clean: Record<string, AnalyticsValue> = {};
    for (const [key, value] of Object.entries(properties)) {
      if (FORBIDDEN_PROPERTY.test(key)) continue;
      clean[key] = value;
    }
    return clean;
  }

  /** Extension point for a future analytics vendor; today it only logs in dev tools. */
  private deliver(record: AnalyticsRecord): void {
    if (typeof console !== "undefined") console.debug("[analytics]", record.event, record.properties);
  }

  private persist(): void {
    try {
      localStorage.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify(this._events()));
    } catch {
      // storage full or blocked: keep the in-memory buffer only
    }
  }

  private readBuffer(): AnalyticsRecord[] {
    try {
      const raw = localStorage.getItem(ANALYTICS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private createSessionId(): string {
    try {
      const existing = sessionStorage.getItem("nurse-pulse-analytics-session");
      if (existing) return existing;
      const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now());
      sessionStorage.setItem("nurse-pulse-analytics-session", id);
      return id;
    } catch {
      return String(Date.now());
    }
  }
}

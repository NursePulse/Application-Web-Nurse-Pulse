import { Injectable, computed, inject, signal } from "@angular/core";
import {
  AuditAction,
  AuditActionType,
  AuditLog,
  AuditedEntityType,
} from "../domain/model/audit-log.entity";
import {
  AuditApiEndpoint,
  AuditLogQuery,
} from "../infrastructure/audit-api-endpoint";
import { AuditAssembler } from "../infrastructure/audit-assembler";
import { AuthStore } from "@iam/application/auth.store";
import { UserRole } from "@iam/domain/model/user.entity";

const DEFAULT_ACTOR = "Equipo clínico";
export const AUDIT_PAGE_SIZE = 20;

export interface AuditFilters {
  actionType: string;
  entityType: string;
  performedBy: string;
  /** yyyy-MM-dd (local date), inclusive. */
  from: string;
  /** yyyy-MM-dd (local date), inclusive. */
  to: string;
}

export const EMPTY_AUDIT_FILTERS: AuditFilters = {
  actionType: "",
  entityType: "",
  performedBy: "",
  from: "",
  to: "",
};

/** Newest first; entries with the same timestamp keep the server's insertion order (id DESC). */
export function sortChronologically(logs: AuditLog[]): AuditLog[] {
  return [...logs].sort((a, b) => {
    const byTime = b.performedAt.getTime() - a.performedAt.getTime();
    if (byTime !== 0) return byTime;
    return Number(b.id) - Number(a.id);
  });
}

/** Converts the UI filters (local dates) into the backend query (ISO instants). */
export function toAuditQuery(filters: AuditFilters, page: number): AuditLogQuery {
  const startOfDay = (d: string) => new Date(`${d}T00:00:00`).toISOString();
  const endOfDay = (d: string) => new Date(`${d}T23:59:59.999`).toISOString();
  return {
    page,
    size: AUDIT_PAGE_SIZE,
    actionType: filters.actionType || null,
    entityType: filters.entityType || null,
    performedBy: filters.performedBy.trim() || null,
    from: filters.from ? startOfDay(filters.from) : null,
    to: filters.to ? endOfDay(filters.to) : null,
  };
}
const CLINICAL_AUDIT_ROLES: UserRole[] = [
  "ROLE_NURSE",
  "ROLE_DOCTOR",
  "ROLE_ADMIN",
];

@Injectable({ providedIn: "root" })
export class AuditStore {
  private readonly api = inject(AuditApiEndpoint);
  private readonly authStore = inject(AuthStore);

  private readonly _logs = signal<AuditLog[]>([]);
  readonly logs = this._logs.asReadonly();
  readonly exportingPdf = signal(false);
  readonly loading = signal(false);
  readonly loadError = signal(false);

  private readonly _filters = signal<AuditFilters>({ ...EMPTY_AUDIT_FILTERS });
  readonly filters = this._filters.asReadonly();
  private readonly _page = signal(0);
  readonly page = this._page.asReadonly();
  private readonly _totalElements = signal(0);
  /** Total entries matching the filters on the server (not just the loaded page). */
  readonly totalElements = this._totalElements.asReadonly();
  private readonly _totalPages = signal(0);
  readonly totalPages = this._totalPages.asReadonly();
  readonly hasPrevious = computed(() => this._page() > 0);
  readonly hasNext = computed(() => this._page() + 1 < this._totalPages());

  /** Loads a page of the audit trail. Without arguments it resets to page 0 with no filters. */
  loadLogs(filters: AuditFilters = EMPTY_AUDIT_FILTERS, page = 0): void {
    // Backend restricts audit reads to doctors and administrators.
    if (!this.authStore.hasAnyRole(["ROLE_DOCTOR", "ROLE_ADMIN"])) return;
    this._filters.set({ ...filters });
    this._page.set(Math.max(0, page));
    this.loading.set(true);
    this.loadError.set(false);
    this.api.getPage(toAuditQuery(filters, Math.max(0, page))).subscribe({
      next: (response) => {
        this._logs.set(sortChronologically(AuditAssembler.toEntityList(response.content ?? [])));
        this._totalElements.set(response.totalElements ?? response.content?.length ?? 0);
        this._totalPages.set(response.totalPages ?? 1);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      },
    });
  }

  applyFilters(filters: AuditFilters): void {
    this.loadLogs(filters, 0);
  }

  goToPage(page: number): void {
    if (page < 0 || (this._totalPages() > 0 && page >= this._totalPages())) return;
    this.loadLogs(this._filters(), page);
  }

  exportPdf(): void {
    if (!this.authStore.hasAnyRole(["ROLE_DOCTOR", "ROLE_ADMIN"])) return;
    this.exportingPdf.set(true);
    this.api.exportPdf(toAuditQuery(this._filters(), 0)).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "auditoria-nursepulse.pdf";
        link.click();
        URL.revokeObjectURL(url);
        this.exportingPdf.set(false);
        // The backend records the export itself; reload so the new entry shows up.
        this.loadLogs(this._filters(), this._page());
      },
      error: () => this.exportingPdf.set(false),
    });
  }

  register(
    action: AuditAction,
    description: string,
    target?: { entityId?: string; patientId?: string | number | null },
  ): void {
    if (!this.authStore.hasAnyRole(CLINICAL_AUDIT_ROLES)) return;
    const context = this.resolveAuditContext(action);
    const patientId = Number(target?.patientId);

    const request = {
      patientId: Number.isFinite(patientId) && patientId > 0 ? patientId : null,
      entityType: context.entityType,
      entityId: target?.entityId || crypto.randomUUID(),
      actionType: context.actionType,
      // Informative only: the backend stores the authenticated user and, without a
      // client timestamp, the server time (a skewed client clock broke the order).
      performedBy: this.authStore.user()?.username ?? DEFAULT_ACTOR,
      metadata: {
        description,
        source: "frontend",
      },
    };

    this.api.create(request).subscribe({
      next: (created) => {
        const filtered = Object.values(this._filters()).some(Boolean);
        if (this._page() !== 0 || filtered) return;
        this._logs.update((list) =>
          sortChronologically([AuditAssembler.toEntity(created), ...list]).slice(0, AUDIT_PAGE_SIZE),
        );
        this._totalElements.update((total) => total + 1);
      },
      // Audit persistence must not interrupt the clinical operation that
      // originated the entry. The backend remains the source of truth.
      error: () => undefined,
    });
  }

  private resolveAuditContext(action: AuditAction): {
    entityType: AuditedEntityType;
    actionType: AuditActionType;
  } {
    switch (action) {
      case AuditAction.PATIENT_CREATED:
        return { entityType: "PATIENT", actionType: "CREATE" };
      case AuditAction.VITAL_SIGN_RECORDED:
        return {
          entityType: "VITAL_SIGNS",
          actionType: "VITAL_SIGNS_RECORDED",
        };
      case AuditAction.SBAR_TRANSFER:
        return { entityType: "SBAR_HANDOVER", actionType: "HANDOVER" };
      case AuditAction.ALERT_CREATED:
        return { entityType: "ALERT", actionType: "ALERT_TRIGGERED" };
      case AuditAction.ALERT_ACKNOWLEDGED:
        return { entityType: "ALERT", actionType: "ALERT_ACKNOWLEDGED" };
      case AuditAction.ALERT_RESOLVED:
        return { entityType: "ALERT", actionType: "UPDATE" };
      case AuditAction.CLINICAL_EVENT_REGISTERED:
        return { entityType: "CLINICAL_EVENT", actionType: "CREATE" };
      case AuditAction.REPORT_GENERATED:
      case AuditAction.DASHBOARD_ACCESSED:
      case AuditAction.AUDIT_EXECUTED:
        return { entityType: "AUDIT_LOG", actionType: "VIEW" };
      case AuditAction.BUSINESS_TRANSACTION_EXECUTED:
      default:
        return { entityType: "AUDIT_LOG", actionType: "UPDATE" };
    }
  }
}

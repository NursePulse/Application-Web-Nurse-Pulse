import { Injectable, inject, signal } from "@angular/core";
import {
  AuditAction,
  AuditActionType,
  AuditLog,
  AuditedEntityType,
} from "../domain/model/audit-log.entity";
import { AuditApiEndpoint } from "../infrastructure/audit-api-endpoint";
import { AuditAssembler } from "../infrastructure/audit-assembler";
import { AuthStore } from "@iam/application/auth.store";
import { UserRole } from "@iam/domain/model/user.entity";

const DEFAULT_ACTOR = "Equipo clínico";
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

  loadLogs(): void {
    // Backend restricts audit reads to doctors and administrators.
    if (!this.authStore.hasAnyRole(["ROLE_DOCTOR", "ROLE_ADMIN"])) return;
    this.api.getAll().subscribe((response) => {
      const logs = AuditAssembler.toEntityList(response).sort(
        (a, b) => b.performedAt.getTime() - a.performedAt.getTime(),
      );

      this._logs.set(logs);
    });
  }

  exportPdf(): void {
    if (!this.authStore.hasAnyRole(["ROLE_DOCTOR", "ROLE_ADMIN"])) return;
    this.exportingPdf.set(true);
    this.api.exportPdf().subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "auditoria-nursepulse.pdf";
        link.click();
        URL.revokeObjectURL(url);
        this.exportingPdf.set(false);
        // The backend records the export itself; reload so the new entry shows up.
        this.loadLogs();
      },
      error: () => this.exportingPdf.set(false),
    });
  }

  /**
   * Registers a client-side audit entry. When the audited entity is known, pass
   * its real id (and patient) so the entry can be traced back to it; otherwise a
   * random id is used. performedBy is informative only: the backend always
   * stores the authenticated user. Alert attend/close are audited by the
   * backend itself and must not be registered here (avoids duplicates).
   */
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
      performedBy: this.authStore.user()?.username ?? DEFAULT_ACTOR,
      performedAt: new Date().toISOString(),
      metadata: {
        description,
        source: "frontend",
      },
    };

    this.api.create(request).subscribe({
      next: (created) => {
        this._logs.update((list) => [
          AuditAssembler.toEntity(created),
          ...list,
        ]);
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

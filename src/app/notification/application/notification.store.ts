import { AnalyticsService } from "@shared/application/analytics.service";
import { HttpErrorResponse } from "@angular/common/http";
import { Injectable, inject, signal } from "@angular/core";
import { finalize } from "rxjs";
import {
  Alert,
  AlertSeverity,
  AlertStatus,
  AlertType,
} from "../domain/model/alert.entity";
import { NotificationApiEndpoint } from "../infrastructure/notification-api-endpoint";
import { AlertAssembler } from "../infrastructure/alert-assembler";
import { AlertResponse } from "../infrastructure/alert-response";
import { AuditStore } from "@audit/application/audit.store";
import { AuditAction } from "@audit/domain/model/audit-log.entity";
import { PatientStore } from "@patient/application/patient.store";
import { AuthStore } from "@iam/application/auth.store";
import { UserRole } from "@iam/domain/model/user.entity";

const ALERT_CLOSING_ROLES: UserRole[] = ["ROLE_DOCTOR", "ROLE_ADMIN"];

/** Same limit the backend enforces on CloseAlertResource.resolutionNotes. */
export const RESOLUTION_NOTES_MAX_LENGTH = 255;

export type AlertFilter =
  | "Todas"
  | "Activas"
  | "Atendidas"
  | "Críticas"
  | "Altas"
  | "Moderadas"
  | "Bajas"
  | "Cerradas";

export interface AlertActionNotice {
  key: string;
  params: Record<string, string>;
}

interface ClinicalAlertPayload {
  patientId: string;
  patientName?: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  sourceType?: string;
  sourceId?: string;
}

interface ManualAlertPayload {
  patientId: string;
  type: AlertType;
  severity: AlertSeverity;
  description: string;
}

@Injectable({ providedIn: "root" })
export class NotificationStore {
  private readonly api = inject(NotificationApiEndpoint);
  private readonly audit = inject(AuditStore);
  private readonly patientStore = inject(PatientStore);
  private readonly authStore = inject(AuthStore);
  private readonly analytics = inject(AnalyticsService, { optional: true });

  private _alerts = signal<Alert[]>([]);
  readonly alerts = this._alerts.asReadonly();
  private readonly _pendingAlertIds = signal<ReadonlySet<string>>(new Set());
  private readonly _actionErrorKey = signal<string | null>(null);
  readonly actionErrorKey = this._actionErrorKey.asReadonly();
  private readonly _actionNotice = signal<AlertActionNotice | null>(null);
  readonly actionNotice = this._actionNotice.asReadonly();
  readonly saving = signal(false);

  loadAlerts(): void {
    this._actionErrorKey.set(null);
    this.api.getAll().subscribe({
      next: (res) => {
        const alerts = AlertAssembler.toEntityList(res, (id) =>
          this.resolvePatientName(id),
        ).sort((a, b) => b.triggeredAt.getTime() - a.triggeredAt.getTime());

        this._alerts.set(alerts);
      },
      error: () => this._actionErrorKey.set("alerts.errors.load"),
    });
  }

  createManualAlert(request: ManualAlertPayload, onSuccess?: () => void): void {
    if (this.saving()) return;
    this.saving.set(true);
    this._actionErrorKey.set(null);

    const payload = {
      patientId: Number(request.patientId),
      type: request.type,
      severity: this.resolveSeverity(request.severity),
      description: request.description,
    };

    this.api.create(payload).subscribe({
      next: (created) => {
        const alert = AlertAssembler.toEntity(
          created,
          this.resolvePatientName(String(created.patientId)),
        );
        this._alerts.update((list) => [alert, ...list]);
        this.audit.register(
          AuditAction.ALERT_CREATED,
          `Creó alerta para ${alert.patientName}: ${alert.title}`,
          { entityId: alert.id, patientId: alert.patientId },
        );
        this.saving.set(false);
        onSuccess?.();
      },
      error: () => {
        this.saving.set(false);
        this._actionErrorKey.set("alerts.errors.save");
      },
    });
  }

  createClinicalAlert(request: ClinicalAlertPayload): void {
    const payload = {
      patientId: Number(request.patientId),
      type: this.resolveAlertType(request.sourceType),
      severity: this.resolveSeverity(request.severity),
      description: `${request.title}: ${request.message}`,
    };

    this.api.create(payload).subscribe({
      next: (created) => {
        const alert = AlertAssembler.toEntity(
          created,
          request.patientName ??
            this.resolvePatientName(String(created.patientId)),
        );
        this._alerts.update((list) => [alert, ...list]);
        this.audit.register(
          AuditAction.ALERT_CREATED,
          `Alerta generada para ${alert.patientName}: ${alert.title}`,
          { entityId: alert.id, patientId: alert.patientId },
        );
      },
      error: () => this._actionErrorKey.set("alerts.errors.save"),
    });
  }

  /**
   * OPEN -> ATTENDED. The backend records attendedBy/attendedAt from the
   * authenticated session and writes the audit entry itself (TB-US-08), so the
   * client does not register a second, duplicated audit record.
   */
  acknowledge(alertId: string): void {
    if (!this.beginAction(alertId)) return;

    this.api
      .acknowledge(alertId)
      .pipe(finalize(() => this.endAction(alertId)))
      .subscribe({
        next: (updated) => {
          this.replaceAlert(updated);
          this.analytics?.track("alert_attended", { severity: String(updated.severity) });
          this._actionNotice.set({
            key: "alerts.attendSuccess",
            params: { id: String(updated.id) },
          });
        },
        error: (error: unknown) => this.handleActionError(error),
      });
  }

  /**
   * Closes an alert after the user confirmed it in the closure dialog
   * (TB-US-07). The resolution notes are mandatory; closedBy/closedAt and the
   * audit entry are produced by the backend from the authenticated session.
   */
  resolve(
    alertId: string,
    resolutionNotes: string,
    onSuccess?: () => void,
  ): void {
    if (!this.authStore.hasAnyRole(ALERT_CLOSING_ROLES)) {
      this._actionErrorKey.set("alerts.closeForbidden");
      return;
    }

    const notes = (resolutionNotes ?? "").trim();
    if (!notes) {
      this._actionErrorKey.set("alerts.resolutionRequired");
      return;
    }
    if (notes.length > RESOLUTION_NOTES_MAX_LENGTH) {
      this._actionErrorKey.set("alerts.resolutionTooLong");
      return;
    }

    if (!this.beginAction(alertId)) return;

    this.api
      .resolve(alertId, notes)
      .pipe(finalize(() => this.endAction(alertId)))
      .subscribe({
        next: (updated) => {
          this.replaceAlert(updated);
          this._actionNotice.set({
            key: "alerts.closeSuccess",
            params: { id: String(updated.id) },
          });
          onSuccess?.();
        },
        error: (error: unknown) => this.handleActionError(error),
      });
  }

  isActionPending(alertId: string): boolean {
    return this._pendingAlertIds().has(alertId);
  }

  clearActionError(): void {
    this._actionErrorKey.set(null);
  }

  clearActionNotice(): void {
    this._actionNotice.set(null);
  }

  findById(alertId: string): Alert | undefined {
    return this._alerts().find((alert) => alert.id === alertId);
  }

  /** Severity first (Critical > High > Moderate > Low), then most recent first (EC-06). */
  private static readonly byPriorityThenDate = (a: Alert, b: Alert): number =>
    a.severityPriority - b.severityPriority ||
    b.triggeredAt.getTime() - a.triggeredAt.getTime();

  filterBy(status: AlertFilter): Alert[] {
    if (status === "Cerradas") {
      return this._alerts()
        .filter((a) => a.status === AlertStatus.CLOSED)
        .sort((a, b) => b.triggeredAt.getTime() - a.triggeredAt.getTime());
    }

    if (status === "Activas") {
      return this._alerts()
        .filter((a) => a.status === AlertStatus.OPEN)
        .sort(NotificationStore.byPriorityThenDate);
    }

    if (status === "Atendidas") {
      return this._alerts()
        .filter((a) => a.status === AlertStatus.ATTENDED)
        .sort(NotificationStore.byPriorityThenDate);
    }

    const alerts = this._alerts().filter(
      (a) => a.status !== AlertStatus.CLOSED,
    );

    const bySeverity: Partial<Record<AlertFilter, AlertSeverity>> = {
      Críticas: AlertSeverity.CRITICAL,
      Altas: AlertSeverity.HIGH,
      Moderadas: AlertSeverity.MEDIUM,
      Bajas: AlertSeverity.LOW,
    };
    const severity = bySeverity[status];
    if (severity) {
      return alerts
        .filter((a) => a.severity === severity)
        .sort(NotificationStore.byPriorityThenDate);
    }

    return alerts.sort(NotificationStore.byPriorityThenDate);
  }

  private resolvePatientName(patientId: string): string {
    return (
      this.patientStore.patients().find((patient) => patient.id === patientId)
        ?.fullName ?? `Paciente #${patientId}`
    );
  }

  private resolveAlertType(sourceType?: string): AlertType {
    if (sourceType === "VITAL_SIGN") return AlertType.RESPIRATORY;
    if (sourceType === "CLINICAL_EVENT") return AlertType.OTHER;
    return AlertType.OTHER;
  }

  private resolveSeverity(severity: AlertSeverity): AlertSeverity {
    if (severity === AlertSeverity.CRITICAL) return AlertSeverity.CRITICAL;
    if (severity === AlertSeverity.HIGH) return AlertSeverity.HIGH;
    if (severity === AlertSeverity.LOW) return AlertSeverity.LOW;
    return AlertSeverity.MEDIUM;
  }

  private replaceAlert(updated: AlertResponse): void {
    const alert = AlertAssembler.toEntity(
      updated,
      this.resolvePatientName(String(updated.patientId)),
    );
    this._alerts.update((list) =>
      list.map((a) => (a.id === alert.id ? alert : a)),
    );
  }

  private beginAction(alertId: string): boolean {
    if (this.isActionPending(alertId)) return false;

    this._actionErrorKey.set(null);
    this._actionNotice.set(null);
    this._pendingAlertIds.update((current) => {
      const next = new Set(current);
      next.add(alertId);
      return next;
    });
    return true;
  }

  private endAction(alertId: string): void {
    this._pendingAlertIds.update((current) => {
      const next = new Set(current);
      next.delete(alertId);
      return next;
    });
  }

  private handleActionError(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : -1;
    const keys: Record<number, string> = {
      0: "alerts.errors.network",
      400: "alerts.errors.invalidRequest",
      401: "alerts.errors.sessionExpired",
      403: "alerts.actionForbidden",
      404: "alerts.errors.notFound",
      409: "alerts.errors.invalidState",
      422: "alerts.errors.invalidState",
    };
    this._actionErrorKey.set(keys[status] ?? "alerts.actionFailed");

    // The alert changed on the server (e.g. already closed by someone else):
    // reload so the card shows the real state instead of a stale one.
    if (status === 404 || status === 409 || status === 422) {
      this.reloadAlertsKeepingError();
    }
  }

  private reloadAlertsKeepingError(): void {
    this.api.getAll().subscribe({
      next: (res) => {
        const alerts = AlertAssembler.toEntityList(res, (id) =>
          this.resolvePatientName(id),
        ).sort((a, b) => b.triggeredAt.getTime() - a.triggeredAt.getTime());
        this._alerts.set(alerts);
      },
      error: () => undefined,
    });
  }
}

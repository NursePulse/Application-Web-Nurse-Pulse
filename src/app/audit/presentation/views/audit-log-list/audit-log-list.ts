import { AnalyticsService } from "@shared/application/analytics.service";
import { Component, computed, inject, OnInit, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  AuditFilters,
  AuditStore,
  EMPTY_AUDIT_FILTERS,
} from "../../../application/audit.store";

/** Values accepted by the backend enums (AuditActionType / AuditedEntityType). */
export const AUDIT_ACTION_TYPES = [
  "CREATE",
  "UPDATE",
  "DELETE",
  "VIEW",
  "SIGN",
  "HANDOVER",
  "ALERT_TRIGGERED",
  "ALERT_ACKNOWLEDGED",
  "VITAL_SIGNS_RECORDED",
  "CLINICAL_NOTE_ADDED",
] as const;

export const AUDIT_ENTITY_TYPES = [
  "PATIENT",
  "VITAL_SIGNS",
  "SBAR_HANDOVER",
  "CLINICAL_EVENT",
  "ALERT",
  "USER",
  "AUDIT_LOG",
] as const;

@Component({
  selector: "app-audit-log-list",
  standalone: true,
  imports: [TranslatePipe, DatePipe, FormsModule],
  templateUrl: "./audit-log-list.html",
  styleUrl: "./audit-log-list.css",
})
export class AuditLogListComponent implements OnInit {
  protected store = inject(AuditStore);
  protected readonly actionTypes = AUDIT_ACTION_TYPES;
  protected readonly entityTypes = AUDIT_ENTITY_TYPES;

  /** Editable copy of the server-side filters; applied on submit. */
  protected form: AuditFilters = { ...EMPTY_AUDIT_FILTERS };
  /** Free-text search within the loaded page (description, user, action). */
  readonly search = signal("");
  readonly dateRangeInvalid = signal(false);

  private readonly translate = inject(TranslateService);

  readonly visibleLogs = computed(() => {
    const term = this.search().trim().toLowerCase();
    const logs = this.store.logs();
    if (!term) return logs;
    return logs.filter((log) =>
      [log.description, log.username, log.actionLabel, this.translate.instant(log.actionKey), log.code]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  });

  private readonly analytics = inject(AnalyticsService, { optional: true });

  ngOnInit(): void {
    this.store.loadLogs();
    this.analytics?.track("audit_log_viewed", { patient_filter_used: false, filters_used: false });
  }

  applyFilters(): void {
    if (this.form.from && this.form.to && this.form.from > this.form.to) {
      this.dateRangeInvalid.set(true);
      return;
    }
    this.dateRangeInvalid.set(false);
    this.store.applyFilters({ ...this.form });
    this.analytics?.track("audit_log_viewed", {
      patient_filter_used: false,
      filters_used: Object.values(this.form).some((value) => String(value).trim() !== ""),
    });
  }

  clearFilters(): void {
    this.form = { ...EMPTY_AUDIT_FILTERS };
    this.search.set("");
    this.dateRangeInvalid.set(false);
    this.store.applyFilters({ ...EMPTY_AUDIT_FILTERS });
  }

  previousPage(): void {
    this.store.goToPage(this.store.page() - 1);
  }

  nextPage(): void {
    this.store.goToPage(this.store.page() + 1);
  }
}

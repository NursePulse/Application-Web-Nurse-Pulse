import { AnalyticsService } from "@shared/application/analytics.service";
import {
  Component,
  computed,
  effect,
  inject,
  OnInit,
  signal,
} from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute, Router } from "@angular/router";
import {
  AlertFilter,
  NotificationStore,
  RESOLUTION_NOTES_MAX_LENGTH,
} from "../../../application/notification.store";
import { PatientStore } from "@patient/application/patient.store";
import {
  Alert,
  AlertSeverity,
  AlertStatus,
  AlertType,
} from "../../../domain/model/alert.entity";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { AuthStore } from "@iam/application/auth.store";

@Component({
  selector: "app-alert-list",
  standalone: true,
  imports: [TranslatePipe, DatePipe, FormsModule],
  templateUrl: "./alert-list.html",
  styleUrl: "./alert-list.css",
})
export class AlertListComponent implements OnInit {
  protected store = inject(NotificationStore);
  protected patientStore = inject(PatientStore);
  protected authStore = inject(AuthStore);
  private translate = inject(TranslateService);
  private route = inject(ActivatedRoute, { optional: true });
  private router = inject(Router, { optional: true });

  protected readonly AlertStatus = AlertStatus;
  protected readonly AlertSeverity = AlertSeverity;
  protected readonly AlertType = AlertType;
  protected readonly canCloseAlerts = computed(() =>
    this.authStore.hasAnyRole(["ROLE_DOCTOR", "ROLE_ADMIN"]),
  );

  protected readonly resolutionMaxLength = RESOLUTION_NOTES_MAX_LENGTH;

  selectedFilter = signal<AlertFilter>("Todas");
  private readonly analytics = inject(AnalyticsService, { optional: true });
  private listOpenedAt = Date.now();
  private firstAlertTracked = false;

  /** Alert shown in the closure confirmation dialog (TB-US-07). */
  readonly closingAlert = signal<Alert | null>(null);
  readonly resolutionNotes = signal("");
  readonly trimmedResolutionNotes = computed(() =>
    this.resolutionNotes().trim(),
  );
  readonly resolutionTooLong = computed(
    () => this.trimmedResolutionNotes().length > RESOLUTION_NOTES_MAX_LENGTH,
  );
  readonly closingInProgress = computed(() => {
    const alert = this.closingAlert();
    return alert !== null && this.store.isActionPending(alert.id);
  });
  readonly canConfirmClosure = computed(
    () =>
      this.trimmedResolutionNotes().length > 0 &&
      !this.resolutionTooLong() &&
      !this.closingInProgress(),
  );

  /** Alert id requested from the header quick action (?close=<id>). */
  private readonly requestedCloseId = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.requestedCloseId();
      if (!id) return;
      const alert = this.store.findById(id);
      if (!alert) return;
      this.requestedCloseId.set(null);
      if (alert.status !== AlertStatus.CLOSED) this.resolve(alert.id);
    });
  }
  showForm = signal(false);
  errorMessage = signal<string | null>(null);

  form = {
    patientId: "",
    type: AlertType.CARDIAC,
    severity: AlertSeverity.CRITICAL,
    description: "",
  };

  ngOnInit(): void {
    this.listOpenedAt = Date.now();
    this.firstAlertTracked = false;
    this.analytics?.track("alert_list_viewed", { filter: this.selectedFilter() });
    this.store.clearActionError();
    this.store.clearActionNotice();
    const requested = this.route?.snapshot.queryParamMap.get("close");
    if (requested) {
      this.requestedCloseId.set(requested);
      this.router?.navigate([], {
        queryParams: { close: null },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    }
    this.patientStore.loadPatients();
    this.store.loadAlerts();
  }

  openCreateForm(): void {
    this.errorMessage.set(null);
    this.form = {
      patientId: "",
      type: AlertType.CARDIAC,
      severity: AlertSeverity.CRITICAL,
      description: "",
    };
    this.showForm.set(true);
  }

  cancelForm(): void {
    this.errorMessage.set(null);
    this.showForm.set(false);
  }

  saveAlert(): void {
    if (this.store.saving()) return;
    this.errorMessage.set(null);

    if (!this.form.patientId) {
      this.errorMessage.set(this.translate.instant("alerts.patientRequired"));
      return;
    }

    if (!this.form.description.trim()) {
      this.errorMessage.set(
        this.translate.instant("alerts.descriptionRequired"),
      );
      return;
    }

    if (this.form.description.trim().length > 255) {
      this.errorMessage.set(
        this.translate.instant("alerts.descriptionTooLong"),
      );
      return;
    }

    this.store.createManualAlert(
      {
        patientId: this.form.patientId,
        type: this.form.type,
        severity: this.form.severity,
        description: this.form.description.trim(),
      },
      () => this.cancelForm(),
    );
  }

  selectFilter(filter: AlertFilter): void {
    if (this.selectedFilter() === filter) return;
    this.selectedFilter.set(filter);
    this.analytics?.track("alert_list_viewed", { filter });
  }

  /** First alert the user acts on since opening the list (M-05 / H-05). */
  private trackFirstOpened(id: string): void {
    if (this.firstAlertTracked) return;
    this.firstAlertTracked = true;
    this.analytics?.track("alert_first_opened", {
      severity: this.store.findById(id)?.severity ?? null,
      duration_ms: Date.now() - this.listOpenedAt,
    });
  }

  acknowledge(id: string): void {
    this.trackFirstOpened(id);
    if (this.store.isActionPending(id)) return;
    this.store.acknowledge(id);
  }

  /** Opens the closure confirmation dialog. No request is sent yet. */
  resolve(id: string): void {
    if (!this.canCloseAlerts() || this.store.isActionPending(id)) return;
    const alert = this.store.findById(id);
    if (!alert || alert.status === AlertStatus.CLOSED) return;
    this.trackFirstOpened(id);

    this.store.clearActionError();
    this.resolutionNotes.set("");
    this.closingAlert.set(alert);
  }

  /** Cancel: closes the dialog without any request; the alert is untouched. */
  cancelClosure(): void {
    if (this.closingInProgress()) return;
    this.closingAlert.set(null);
    this.resolutionNotes.set("");
  }

  confirmClosure(): void {
    const alert = this.closingAlert();
    if (!alert || !this.canConfirmClosure()) return;

    this.store.resolve(alert.id, this.trimmedResolutionNotes(), () => {
      this.closingAlert.set(null);
      this.resolutionNotes.set("");
    });
  }

  onResolutionNotesInput(value: string): void {
    this.resolutionNotes.set(value);
  }

  activeCount(): number {
    return this.store.alerts().filter((a) => a.status !== AlertStatus.CLOSED)
      .length;
  }
}

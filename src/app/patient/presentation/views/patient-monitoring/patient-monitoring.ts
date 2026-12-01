import {
  AnalyticsService,
  toPatientRef,
} from "@shared/application/analytics.service";
import { Component, computed, inject, OnInit, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { PatientStore } from "../../../application/patient.store";
import { PatientApiEndpoint } from "../../../infrastructure/patient-api-endpoint";
import { PatientAssembler } from "../../../infrastructure/patient-assembler";
import { Patient } from "../../../domain/model/patient.entity";
import { VitalSignStore } from "@vital-sign/application/vital-sign.store";
import { ClinicalEventStore } from "@clinical-event/application/clinical-event.store";
import { NotificationStore } from "@notification/application/notification.store";
import { SbarStore } from "@sbar/application/sbar.store";
import { AuditStore } from "@audit/application/audit.store";
import { AlertStatus } from "@notification/domain/model/alert.entity";
import { VitalSign } from "@vital-sign/domain/model/vital-sign.entity";
import { TranslatePipe } from "@ngx-translate/core";

type TrendParam =
  | "heartRate"
  | "respiratoryRate"
  | "systolic"
  | "diastolic"
  | "oxygenSaturation"
  | "temperature";

type TimeRange = "24h" | "7d" | "30d" | "all";

interface TrendChart {
  width: number;
  height: number;
  min: number;
  max: number;
  polyline: string;
  coords: { x: number; y: number; value: number; recordedAt: Date }[];
}

@Component({
  selector: "app-patient-monitoring",
  standalone: true,
  imports: [TranslatePipe, DatePipe, RouterLink],
  templateUrl: "./patient-monitoring.html",
  styleUrl: "./patient-monitoring.css",
})
export class PatientMonitoringComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private patientStore = inject(PatientStore);
  private patientApi = inject(PatientApiEndpoint);

  protected vitalSignStore = inject(VitalSignStore);
  protected eventStore = inject(ClinicalEventStore);
  protected notificationStore = inject(NotificationStore);
  protected sbarStore = inject(SbarStore);
  protected auditStore = inject(AuditStore);

  private readonly analytics = inject(AnalyticsService, { optional: true });
  private openedAt = Date.now();

  patient = signal<Patient | null>(null);
  /** Experiment task id from ?task=..., enables the "information found" marker (info_found). */
  readonly experimentTaskId = signal<string | null>(null);
  readonly infoFoundMarked = signal(false);

  protected patientVitals = computed(() =>
    this.vitalSignStore
      .vitalSigns()
      .filter((item) => item.patientId === this.patient()?.id),
  );
  protected patientEvents = computed(() =>
    this.eventStore
      .events()
      .filter((item) => item.patientId === this.patient()?.id),
  );
  protected patientAlerts = computed(() =>
    this.notificationStore
      .alerts()
      .filter((item) => item.patientId === this.patient()?.id),
  );
  protected patientSbar = computed(() =>
    this.sbarStore
      .transfers()
      .filter((item) => item.patientId === this.patient()?.id),
  );
  protected lastVital = computed<VitalSign | undefined>(
    () => this.patientVitals()[0],
  );
  protected activeAlerts = computed(() =>
    this.patientAlerts().filter((item) => item.status !== AlertStatus.CLOSED),
  );

  /** EC-05: trend parameter selector (TB-US-05). */
  protected readonly trendParams: {
    key: TrendParam;
    labelKey: string;
    unit: string;
  }[] = [
    { key: "heartRate", labelKey: "vitals.hr", unit: "bpm" },
    { key: "respiratoryRate", labelKey: "vitals.rr", unit: "rpm" },
    { key: "systolic", labelKey: "vitals.systolic", unit: "mmHg" },
    { key: "diastolic", labelKey: "vitals.diastolic", unit: "mmHg" },
    { key: "oxygenSaturation", labelKey: "vitals.spo2", unit: "%" },
    { key: "temperature", labelKey: "vitals.temperature", unit: "°C" },
  ];
  protected readonly timeRanges: { key: TimeRange; labelKey: string }[] = [
    { key: "24h", labelKey: "monitoring.range24h" },
    { key: "7d", labelKey: "monitoring.range7d" },
    { key: "30d", labelKey: "monitoring.range30d" },
    { key: "all", labelKey: "monitoring.rangeAll" },
  ];

  readonly selectedTrendParam = signal<TrendParam>("heartRate");
  readonly selectedTimeRange = signal<TimeRange>("7d");

  /** Chronological (oldest first), filtered by the selected time range. */
  protected readonly trendVitals = computed<VitalSign[]>(() => {
    const range = this.selectedTimeRange();
    const cutoff = PatientMonitoringComponent.cutoffFor(range);
    return this.patientVitals()
      .filter((v) => !cutoff || v.recordedAt >= cutoff)
      .slice()
      .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
  });

  protected readonly trendChart = computed<TrendChart | null>(() => {
    const points = this.trendVitals();
    if (points.length === 0) return null;

    const param = this.selectedTrendParam();
    const values = points.map((v) => Number(v[param]));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;

    const width = 600;
    const height = 220;
    const padding = 24;

    const coords = points.map((v, i) => {
      const x =
        points.length === 1
          ? width / 2
          : padding + (i / (points.length - 1)) * (width - 2 * padding);
      const y =
        height -
        padding -
        ((Number(v[param]) - min) / span) * (height - 2 * padding);
      return { x, y, value: Number(v[param]), recordedAt: v.recordedAt };
    });

    return {
      width,
      height,
      min,
      max,
      polyline: coords.map((c) => `${c.x},${c.y}`).join(" "),
      coords,
    };
  });

  selectTrendParam(param: TrendParam): void {
    this.selectedTrendParam.set(param);
    this.analytics?.track("monitoring_trend_param_selected", { param });
  }

  selectTimeRange(range: TimeRange): void {
    this.selectedTimeRange.set(range);
    this.analytics?.track("monitoring_trend_range_selected", { range });
  }

  private static cutoffFor(range: TimeRange): Date | null {
    if (range === "all") return null;
    const now = Date.now();
    const days = range === "24h" ? 1 : range === "7d" ? 7 : 30;
    return new Date(now - days * 24 * 60 * 60 * 1000);
  }

  ngOnInit(): void {
    this.patientStore.loadPatients();
    this.vitalSignStore.loadVitalSigns();
    this.eventStore.loadEvents();
    this.notificationStore.loadAlerts();
    this.auditStore.loadLogs();

    const id = this.route.snapshot.paramMap.get("id");
    if (!id) return;

    this.openedAt = Date.now();
    this.experimentTaskId.set(this.route.snapshot.queryParamMap.get("task"));
    this.analytics?.track("patient_monitoring_opened", { patient_ref: toPatientRef(id) });

    const cached = this.patientStore.patients().find((p) => p.id === id);
    if (cached) {
      this.patient.set(cached);
      this.vitalSignStore.loadByPatientId(id);
      return;
    }

    this.patientApi.getById(id).subscribe((found) => {
      this.patient.set(PatientAssembler.toEntity(found));
      this.vitalSignStore.loadByPatientId(id);
    });
  }

  /** Participant marks that the requested information was located (M-03 / H-03). */
  markInfoFound(): void {
    const taskId = this.experimentTaskId();
    if (!taskId || this.infoFoundMarked()) return;
    this.infoFoundMarked.set(true);
    this.analytics?.track("info_found", {
      task_id: taskId,
      duration_ms: Date.now() - this.openedAt,
    });
  }

  goBack(): void {
    this.router.navigate(["/patients"]);
  }
}

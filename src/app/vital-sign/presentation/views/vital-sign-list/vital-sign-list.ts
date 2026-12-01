import { AnalyticsService } from "@shared/application/analytics.service";
import { Component, inject, OnInit, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { VitalSignStore } from "../../../application/vital-sign.store";
import { PatientStore } from "@patient/application/patient.store";
import { AuthStore } from "@iam/application/auth.store";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { validateVitalSignForm } from "../../../domain/services/vital-sign-form.validation";

@Component({
  selector: "app-vital-sign-list",
  standalone: true,
  imports: [TranslatePipe, DatePipe, FormsModule],
  templateUrl: "./vital-sign-list.html",
  styleUrl: "./vital-sign-list.css",
})
export class VitalSignListComponent implements OnInit {
  protected store = inject(VitalSignStore);
  protected patientStore = inject(PatientStore);
  private authStore = inject(AuthStore);
  private translate = inject(TranslateService);

  showForm = signal(false);
  errorMessage = signal<string | null>(null);

  form = this.emptyForm();

  ngOnInit(): void {
    this.patientStore.loadPatients();
    this.store.loadVitalSigns();
  }

  /** Only nurses and admins can record vital signs; doctors can only view. */
  protected canRecordVitalSigns(): boolean {
    return this.authStore.hasAnyRole(["ROLE_NURSE", "ROLE_ADMIN"]);
  }

  private readonly analytics = inject(AnalyticsService, { optional: true });
  private formOpenedAt = 0;
  private validationErrors = 0;

  openForm(): void {
    if (!this.canRecordVitalSigns()) return;
    this.formOpenedAt = Date.now();
    this.validationErrors = 0;
    this.analytics?.track("vital_signs_form_opened");
    this.errorMessage.set(null);
    this.form = this.emptyForm();
    this.showForm.set(true);
  }

  cancelForm(): void {
    this.errorMessage.set(null);
    this.showForm.set(false);
  }

  save(): void {
    if (this.store.saving()) return;
    if (!this.canRecordVitalSigns()) {
      this.errorMessage.set(this.translate.instant("vitals.validation.forbidden"));
      return;
    }
    this.errorMessage.set(this.validateForm());
    if (this.errorMessage()) {
      this.validationErrors++;
      return;
    }

    const openedAt = this.formOpenedAt;
    const validationErrors = this.validationErrors;
    this.store.recordVitalSign(this.form, () => {
      this.analytics?.track("vital_signs_submitted", {
        validation_errors: validationErrors,
        duration_ms: openedAt ? Date.now() - openedAt : null,
      });
      this.cancelForm();
    });
  }

  private emptyForm() {
    return {
      patientId: "",
      heartRate: 78,
      respiratoryRate: 18,
      systolic: 120,
      diastolic: 80,
      oxygenSaturation: 98,
      temperature: 36.5,
      observations: "",
    };
  }

  private validateForm(): string | null {
    const key = validateVitalSignForm(this.form);
    return key ? this.translate.instant(key) : null;
  }
}

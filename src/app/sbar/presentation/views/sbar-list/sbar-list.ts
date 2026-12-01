import { AnalyticsService } from "@shared/application/analytics.service";
import { Component, inject, OnInit, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { SbarStore } from "../../../application/sbar.store";
import { PatientStore } from "@patient/application/patient.store";
import { UsersStore } from "@iam/application/users.store";
import { AuthStore } from "@iam/application/auth.store";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";

@Component({
  selector: "app-sbar-list",
  standalone: true,
  imports: [TranslatePipe, DatePipe, FormsModule],
  templateUrl: "./sbar-list.html",
  styleUrl: "./sbar-list.css",
})
export class SbarListComponent implements OnInit {
  protected store = inject(SbarStore);
  protected patientStore = inject(PatientStore);
  protected usersStore = inject(UsersStore);
  private authStore = inject(AuthStore);
  private translate = inject(TranslateService);

  showForm = signal(false);
  errorMessage = signal<string | null>(null);
  backgroundAutofilled = signal(false);

  form = this.emptyForm();

  ngOnInit(): void {
    this.patientStore.loadPatients();
    this.usersStore.loadUsers();
    this.store.loadTransfers();
  }

  protected receiverOptions() {
    const currentUserId = this.authStore.user()?.id;
    return this.usersStore
      .users()
      .filter(
        (user) => user.roles.includes("ROLE_NURSE") && user.id !== currentUserId,
      );
  }

  /** Only nurses and admins can create or acknowledge a handover; doctors can only view. */
  protected canManageHandovers(): boolean {
    return this.authStore.hasAnyRole(["ROLE_NURSE", "ROLE_ADMIN"]);
  }

  private readonly analytics = inject(AnalyticsService, { optional: true });
  private formOpenedAt = 0;

  openForm(): void {
    if (!this.canManageHandovers()) return;
    this.formOpenedAt = Date.now();
    this.analytics?.track("sbar_form_opened");
    this.errorMessage.set(null);
    this.backgroundAutofilled.set(false);
    this.form = this.emptyForm();
    this.showForm.set(true);
  }

  cancelForm(): void {
    this.errorMessage.set(null);
    this.showForm.set(false);
  }

  /**
   * TB-US-01: prefills Antecedentes with the patient's most recent known
   * background so the nurse doesn't retype it, without touching past
   * handovers — it only seeds this new draft, which stays editable.
   */
  onPatientChange(patientId: string): void {
    this.backgroundAutofilled.set(false);
    if (!patientId || this.form.background.trim()) return;

    const previous = this.store
      .transfers()
      .filter((t) => t.patientId === patientId && t.background.trim())
      .sort((a, b) => b.transferredAt.getTime() - a.transferredAt.getTime())[0];

    if (previous) {
      this.form.background = previous.background;
      this.backgroundAutofilled.set(true);
    }
  }

  /** TB-US-02: a field counts as complete once it meets the same minimum
   * length required by validateForm(), so the visual indicator and the
   * actual save validation never disagree. */
  protected fieldIncomplete(value: string): boolean {
    return value.trim().length < 8;
  }

  protected formIncomplete(): boolean {
    return (
      !this.form.patientId ||
      this.fieldIncomplete(this.form.situation) ||
      this.fieldIncomplete(this.form.background) ||
      this.fieldIncomplete(this.form.assessment) ||
      this.fieldIncomplete(this.form.recommendation)
    );
  }

  save(): void {
    if (this.store.saving()) return;
    if (!this.canManageHandovers()) {
      this.errorMessage.set(this.translate.instant("sbar.validation.forbidden"));
      return;
    }
    this.errorMessage.set(this.validateForm());
    if (this.errorMessage()) return;

    const fieldsCompleted = [
      this.form.situation,
      this.form.background,
      this.form.assessment,
      this.form.recommendation,
    ].filter((value) => !this.fieldIncomplete(value)).length;
    const openedAt = this.formOpenedAt;
    this.store.registerTransfer(
      {
        ...this.form,
        situation: this.form.situation.trim(),
        background: this.form.background.trim(),
        assessment: this.form.assessment.trim(),
        recommendation: this.form.recommendation.trim(),
      },
      () => {
        this.analytics?.track("sbar_submitted", {
          fields_completed: fieldsCompleted,
          duration_ms: openedAt ? Date.now() - openedAt : null,
        });
        this.cancelForm();
      },
    );
  }

  acknowledge(id: string): void {
    if (!this.canManageHandovers()) return;
    this.store.acknowledgeTransfer(id);
  }

  private emptyForm() {
    return {
      patientId: "",
      targetNurseId: "",
      situation: "",
      background: "",
      assessment: "",
      recommendation: "",
    };
  }

  private validateForm(): string | null {
    if (!this.form.patientId)
      return this.translate.instant("sbar.validation.patientRequired");
    if (!this.form.targetNurseId)
      return this.translate.instant("sbar.validation.receiverRequired");
    if (this.form.situation.trim().length < 8)
      return this.translate.instant("sbar.validation.situation");
    if (this.form.situation.trim().length > 1000)
      return this.translate.instant("sbar.validation.situationTooLong");
    if (this.form.background.trim().length < 8)
      return this.translate.instant("sbar.validation.background");
    if (this.form.background.trim().length > 1000)
      return this.translate.instant("sbar.validation.backgroundTooLong");
    if (this.form.assessment.trim().length < 8)
      return this.translate.instant("sbar.validation.assessment");
    if (this.form.assessment.trim().length > 1000)
      return this.translate.instant("sbar.validation.assessmentTooLong");
    if (this.form.recommendation.trim().length < 8)
      return this.translate.instant("sbar.validation.recommendation");
    if (this.form.recommendation.trim().length > 1000)
      return this.translate.instant("sbar.validation.recommendationTooLong");
    return null;
  }
}

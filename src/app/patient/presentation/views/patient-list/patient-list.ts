import { Component, inject, OnInit, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { PatientStore } from "../../../application/patient.store";
import { Router } from "@angular/router";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  MIN_BIRTH_DATE,
  validatePatientForm,
} from "../../../domain/services/patient-form.validation";
import { AuthStore } from "@iam/application/auth.store";
import { UsersStore } from "@iam/application/users.store";
import {
  Patient,
  PatientStatusEnum,
} from "../../../domain/model/patient.entity";


@Component({
  selector: "app-patient-list",
  standalone: true,
  imports: [TranslatePipe, FormsModule],
  templateUrl: "./patient-list.html",
  styleUrl: "./patient-list.css",
})
export class PatientListComponent implements OnInit {
  protected store = inject(PatientStore);
  protected usersStore = inject(UsersStore);
  private router = inject(Router);
  private authStore = inject(AuthStore);
  private translate = inject(TranslateService);

  protected readonly minBirthDate = MIN_BIRTH_DATE;
  protected readonly maxBirthDate = this.todayLocalDate();

  protected doctors() {
    return this.usersStore.users().filter((u) => u.roles.includes("ROLE_DOCTOR"));
  }

  /** Only nurses and admins can admit a new patient; doctors can view/update only. */
  protected canCreatePatient(): boolean {
    return this.authStore.hasAnyRole(["ROLE_NURSE", "ROLE_ADMIN"]);
  }

  /** Only admins can permanently delete a patient record. */
  protected canDeletePatient(): boolean {
    return this.authStore.hasAnyRole(["ROLE_ADMIN"]);
  }

  activeMenu = signal<string | null>(null);
  showForm = signal(false);
  editingPatientId = signal<string | null>(null);
  query = signal("");
  errorMessage = signal<string | null>(null);

  form = this.emptyForm();

  ngOnInit(): void {
    this.store.loadPatients();
    this.usersStore.loadUsers();
  }

  private emptyForm() {
    return {
      firstName: "",
      lastName: "",
      documentNumber: "",
      birthDate: "1980-01-01",
      gender: "Male",
      diagnosis: "",
      roomNumber: "",
      bedNumber: "",
      attendingPhysician: "",
      status: PatientStatusEnum.OBSERVATION,
      admissionDate: this.todayLocalDate(),
    };
  }

  private todayLocalDate(): string {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  }

  private fillForm(patient: Patient): void {
    this.form = {
      firstName: patient.firstName,
      lastName: patient.lastName,
      documentNumber: patient.documentNumber,
      birthDate: patient.birthDate.toISOString().slice(0, 10),
      gender: patient.gender,
      diagnosis: patient.diagnosis,
      roomNumber: patient.roomNumber,
      bedNumber: patient.bedNumber,
      attendingPhysician: patient.attendingPhysician,
      status: patient.status,
      admissionDate: patient.admissionDate.toISOString().slice(0, 10),
    };
  }

  filteredPatients() {
    const value = this.query().trim().toLowerCase();
    if (!value) return this.store.patients();

    return this.store
      .patients()
      .filter((patient) =>
        `${patient.code} ${patient.fullName} ${patient.documentNumber} ${patient.roomNumber} ${patient.bedNumber} ${patient.statusLabel} ${patient.diagnosis}`
          .toLowerCase()
          .includes(value),
      );
  }

  openCreateForm(): void {
    if (!this.canCreatePatient()) return;
    this.errorMessage.set(null);
    this.editingPatientId.set(null);
    this.form = this.emptyForm();
    this.showForm.set(true);
  }

  cancelForm(): void {
    this.errorMessage.set(null);
    this.editingPatientId.set(null);
    this.form = this.emptyForm();
    this.showForm.set(false);
  }

  toggleMenu(patientId: string): void {
    this.activeMenu.update((v) => (v === patientId ? null : patientId));
  }

  closeMenu(): void {
    this.activeMenu.set(null);
  }

  goToMonitoring(patientId: string): void {
    this.closeMenu();
    this.router.navigate(["/patients", patientId, "monitoring"]);
  }

  editPatient(patientId: string): void {
    const patient = this.store.patients().find((p) => p.id === patientId);
    if (!patient) return;

    this.closeMenu();
    this.errorMessage.set(null);
    this.editingPatientId.set(patientId);
    this.fillForm(patient);
    this.showForm.set(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  dischargePatient(patientId: string): void {
    this.closeMenu();

    const confirmed = confirm(this.translate.instant("patients.confirmDischarge"));
    if (!confirmed) return;

    this.store.dischargePatient(patientId);
  }

  deletePatient(patientId: string): void {
    if (!this.canDeletePatient()) return;
    this.closeMenu();

    const confirmed = confirm(this.translate.instant("patients.confirmDelete"));
    if (!confirmed) return;

    this.store.deletePatient(patientId);
  }

  savePatient(): void {
    if (this.store.saving()) return;
    this.errorMessage.set(null);

    const editingId = this.editingPatientId();

    if (!editingId && !this.canCreatePatient()) {
      this.errorMessage.set(this.translate.instant("patients.validation.forbidden"));
      return;
    }

    const validationKey = validatePatientForm(this.form, this.maxBirthDate);
    if (validationKey) {
      this.errorMessage.set(this.translate.instant(validationKey));
      return;
    }

    const documentExists = this.store
      .patients()
      .some(
        (p) =>
          p.documentNumber === this.form.documentNumber.trim() &&
          p.id !== editingId,
      );

    if (documentExists) {
      this.errorMessage.set(this.translate.instant("patients.validation.duplicateDocument"));
      return;
    }

    const request = {
      firstName: this.form.firstName.trim(),
      lastName: this.form.lastName.trim(),
      documentNumber: this.form.documentNumber.trim(),
      birthDate: this.form.birthDate,
      gender: this.form.gender,
      diagnosis: this.form.diagnosis.trim(),
      roomNumber: this.form.roomNumber.trim(),
      bedNumber: this.form.bedNumber.trim(),
      attendingPhysician: this.form.attendingPhysician.trim(),
      status: this.form.status,
      admissionDate: this.form.admissionDate,
    };

    if (editingId) {
      this.store.updatePatient(editingId, request, () => this.cancelForm());
    } else {
      this.store.createPatient(request, () => this.cancelForm());
    }
  }
}

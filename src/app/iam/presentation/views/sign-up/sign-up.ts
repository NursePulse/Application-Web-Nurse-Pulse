import { Component, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { TranslatePipe } from "@ngx-translate/core";
import { AuthStore } from "../../../application/auth.store";
import { ClinicalRegistrationRole } from "../../../infrastructure/sign-up.request";
import { LanguageSwitcherComponent } from "@shared/presentation/components/language-switcher/language-switcher";

const PASSWORD_POLICY_PATTERN = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{12,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Clinical staff registration age (whole years). Same range as the mobile app. */
export const MIN_STAFF_AGE = 18;
export const MAX_STAFF_AGE = 90;

/**
 * Backend validation messages (EN and ES bundles, see messages*.properties) mapped to
 * translated keys. The backend's 400 ProblemDetail only carries the messages, not the
 * field names, so the message text identifies the rule that failed.
 */
const BACKEND_VALIDATION_KEYS: { pattern: RegExp; key: string }[] = [
  { pattern: /between 18 and|entre 18 y/i, key: "access.errors.ageRange" },
  { pattern: /9-digit phone|telefono de 9/i, key: "access.errors.phoneFormat" },
  { pattern: /only letters|solo letras/i, key: "access.errors.nameFormat" },
  { pattern: /valid email|correo valido/i, key: "access.errors.recoveryEmail" },
  { pattern: /uppercase|mayuscula/i, key: "access.errors.passwordLength" },
  { pattern: /ROLE_NURSE or ROLE_DOCTOR/i, key: "access.errors.invalidData" },
  { pattern: /is required|es obligatorio/i, key: "access.errors.required" },
];

@Component({
  selector: "app-sign-up",
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, LanguageSwitcherComponent],
  templateUrl: "./sign-up.html",
  styleUrls: ["../sign-in/sign-in.css", "./sign-up.css"],
})
export class SignUpComponent {
  protected readonly authStore = inject(AuthStore);
  protected readonly registeredEmail = signal<string | null>(null);

  protected username = "";
  protected firstName = "";
  protected lastName = "";
  protected phone = "";
  protected age: number | null = null;
  protected email = "";
  protected password = "";
  protected confirmPassword = "";
  protected showPassword = false;
  protected showConfirmPassword = false;
  protected selectedRole: ClinicalRegistrationRole = "ROLE_NURSE";
  protected readonly errorKey = signal<string | null>(null);

  protected sanitizeName(field: "firstName" | "lastName"): void {
    this[field] = this[field].replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]/g, "").slice(0, 20);
  }

  protected sanitizePhone(): void {
    this.phone = this.phone.replace(/\D/g, "").slice(0, 9);
  }

  protected submit(): void {
    if (this.authStore.loading()) return;

    const username = this.username.trim();
    const firstName = this.firstName.trim();
    const lastName = this.lastName.trim();
    const phone = this.phone.trim();
    const email = this.email.trim();
    if (
      !username ||
      !firstName ||
      !lastName ||
      !phone ||
      this.age === null ||
      !email ||
      !this.password ||
      !this.confirmPassword
    ) {
      this.errorKey.set("access.errors.required");
      return;
    }
    if (username.length < 3 || username.length > 50) {
      this.errorKey.set("access.errors.usernameLength");
      return;
    }
    if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]{1,20}$/.test(firstName) ||
      !/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]{1,20}$/.test(lastName)) {
      this.errorKey.set("access.errors.nameFormat");
      return;
    }
    if (!/^\d{9}$/.test(phone)) {
      this.errorKey.set("access.errors.phoneFormat");
      return;
    }
    if (
      !Number.isInteger(Number(this.age)) ||
      Number(this.age) < MIN_STAFF_AGE ||
      Number(this.age) > MAX_STAFF_AGE
    ) {
      this.errorKey.set("access.errors.ageRange");
      return;
    }
    if (!EMAIL_PATTERN.test(email)) {
      this.errorKey.set("access.errors.recoveryEmail");
      return;
    }
    if (!PASSWORD_POLICY_PATTERN.test(this.password)) {
      this.errorKey.set("access.errors.passwordLength");
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.errorKey.set("access.errors.passwordMismatch");
      return;
    }

    this.errorKey.set(null);
    this.authStore
      .signUp({
        username,
        password: this.password,
        firstName,
        lastName,
        phone,
        age: Number(this.age),
        email,
        role: this.selectedRole,
      })
      .subscribe({
        next: () => this.registeredEmail.set(email),
        error: (error: unknown) => this.errorKey.set(this.toErrorKey(error)),
      });
  }

  private toErrorKey(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) return "access.errors.generic";
    if (error.status === 0) return "access.errors.network";
    if (error.status === 409) return this.toConflictErrorKey(error);
    if (error.status === 400 || error.status === 422) {
      // Never use the raw backend text as a translation key: map it to a known key.
      const message = this.extractBackendMessage(error) ?? "";
      const match = BACKEND_VALIDATION_KEYS.find(({ pattern }) => pattern.test(message));
      return match?.key ?? "access.errors.invalidData";
    }
    return "access.errors.generic";
  }

  private toConflictErrorKey(error: HttpErrorResponse): string {
    const reason = this.extractBackendMessage(error) ?? "";
    if (/email/i.test(reason)) {
      return "access.errors.emailTaken";
    }
    if (/phone/i.test(reason)) {
      return "access.errors.phoneTaken";
    }
    return "access.errors.usernameTaken";
  }

  /** Reads ErrorResource (details/message) and ProblemDetail (detail) bodies. */
  private extractBackendMessage(error: HttpErrorResponse): string | null {
    const body = error.error;
    if (typeof body === "string") return body;
    if (body && typeof body === "object") {
      return body.details ?? body.detail ?? body.message ?? null;
    }
    return null;
  }
}

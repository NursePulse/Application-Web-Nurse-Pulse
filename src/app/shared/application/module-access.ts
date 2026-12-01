import { Injectable, computed, inject } from "@angular/core";
import { AuthStore } from "@iam/application/auth.store";
import { UserRole } from "@iam/domain/model/user.entity";

export type AppModule =
  | "patients"
  | "vitalSigns"
  | "clinicalEvents"
  | "sbar"
  | "alerts"
  | "reports"
  | "audit"
  | "users";

/**
 * Which roles may open each module. Mirrors the backend read permissions in
 * WebSecurityConfiguration (GET rules), so the UI never hides a module a role can
 * read nor shows one the backend would reject. Write actions inside a module are
 * checked separately by each page (e.g. doctors read vital signs and SBAR but do
 * not register them).
 */
export const MODULE_ROLES: Record<AppModule, UserRole[]> = {
  patients: ["ROLE_NURSE", "ROLE_DOCTOR", "ROLE_ADMIN"],
  vitalSigns: ["ROLE_NURSE", "ROLE_DOCTOR", "ROLE_ADMIN"],
  clinicalEvents: ["ROLE_NURSE", "ROLE_DOCTOR", "ROLE_ADMIN"],
  sbar: ["ROLE_NURSE", "ROLE_DOCTOR", "ROLE_ADMIN"],
  alerts: ["ROLE_NURSE", "ROLE_DOCTOR", "ROLE_ADMIN"],
  reports: ["ROLE_DOCTOR", "ROLE_ADMIN"],
  audit: ["ROLE_DOCTOR", "ROLE_ADMIN"],
  users: ["ROLE_ADMIN"],
};

export const MODULE_LABEL_KEYS: Record<AppModule, string> = {
  patients: "common.patients",
  vitalSigns: "common.vitalSigns",
  clinicalEvents: "common.clinicalEvents",
  sbar: "common.sbar",
  alerts: "common.alerts",
  reports: "common.reports",
  audit: "common.audit",
  users: "common.users",
};

export function modulesForRoles(roles: UserRole[]): AppModule[] {
  return (Object.keys(MODULE_ROLES) as AppModule[]).filter((module) =>
    MODULE_ROLES[module].some((role) => roles.includes(role)),
  );
}

/** Module visibility derived from the authenticated user's real roles. */
@Injectable({ providedIn: "root" })
export class ModuleAccess {
  private readonly authStore = inject(AuthStore);

  readonly modules = computed(() =>
    modulesForRoles(this.authStore.user()?.roles ?? []),
  );

  canSee(module: AppModule): boolean {
    return this.modules().includes(module);
  }
}

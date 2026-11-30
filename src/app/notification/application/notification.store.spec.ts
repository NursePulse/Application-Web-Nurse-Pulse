import { HttpErrorResponse } from "@angular/common/http";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { NEVER, of, throwError } from "rxjs";
import { AuditStore } from "@audit/application/audit.store";
import { AuthStore } from "@iam/application/auth.store";
import { User, UserRole } from "@iam/domain/model/user.entity";
import { PatientStore } from "@patient/application/patient.store";
import { NotificationApiEndpoint } from "../infrastructure/notification-api-endpoint";
import { NotificationStore } from "./notification.store";

describe("NotificationStore alert permissions", () => {
  let api: {
    resolve: ReturnType<typeof vi.fn>;
    acknowledge: ReturnType<typeof vi.fn>;
    getAll: ReturnType<typeof vi.fn>;
  };
  let audit: { register: ReturnType<typeof vi.fn> };
  let roles: UserRole[];

  beforeEach(() => {
    roles = [];
    api = {
      resolve: vi.fn(() => NEVER),
      acknowledge: vi.fn(() => NEVER),
      getAll: vi.fn(() => of([])),
    };
    audit = { register: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        NotificationStore,
        { provide: NotificationApiEndpoint, useValue: api },
        { provide: AuditStore, useValue: audit },
        {
          provide: PatientStore,
          useValue: { patients: signal([]).asReadonly() },
        },
        {
          provide: AuthStore,
          useValue: {
            user: signal(new User("1", "clinical.user", roles)).asReadonly(),
            hasAnyRole: (allowedRoles: UserRole[]) =>
              allowedRoles.some((role) => roles.includes(role)),
          },
        },
      ],
    });
  });

  it("does not call the close endpoint for a nurse", () => {
    roles.push("ROLE_NURSE");
    const store = TestBed.inject(NotificationStore);

    store.resolve("alert-1", "Motivo valido");

    expect(api.resolve).not.toHaveBeenCalled();
    expect(store.actionErrorKey()).toBe("alerts.closeForbidden");
  });

  it.each<UserRole>(["ROLE_DOCTOR", "ROLE_ADMIN"])(
    "allows %s to close an alert with a trimmed reason and prevents duplicate requests",
    (role) => {
      roles.push(role);
      const store = TestBed.inject(NotificationStore);

      store.resolve("alert-1", "  Paciente estable  ");
      store.resolve("alert-1", "  Paciente estable  ");

      expect(api.resolve).toHaveBeenCalledTimes(1);
      expect(api.resolve).toHaveBeenCalledWith("alert-1", "Paciente estable");
      expect(store.isActionPending("alert-1")).toBe(true);
    },
  );

  it.each(["", "    ", "\n\t"])(
    "rejects an empty reason (%j) without calling the backend",
    (notes) => {
      roles.push("ROLE_DOCTOR");
      const store = TestBed.inject(NotificationStore);

      store.resolve("alert-1", notes);

      expect(api.resolve).not.toHaveBeenCalled();
      expect(store.actionErrorKey()).toBe("alerts.resolutionRequired");
    },
  );

  it("rejects a reason longer than 255 characters without calling the backend", () => {
    roles.push("ROLE_DOCTOR");
    const store = TestBed.inject(NotificationStore);

    store.resolve("alert-1", "x".repeat(256));

    expect(api.resolve).not.toHaveBeenCalled();
    expect(store.actionErrorKey()).toBe("alerts.resolutionTooLong");
  });

  it.each([
    [0, "alerts.errors.network"],
    [400, "alerts.errors.invalidRequest"],
    [401, "alerts.errors.sessionExpired"],
    [403, "alerts.actionForbidden"],
    [404, "alerts.errors.notFound"],
    [422, "alerts.errors.invalidState"],
    [500, "alerts.actionFailed"],
  ])("maps an HTTP %s on attend to %s", (status, key) => {
    roles.push("ROLE_NURSE");
    api.acknowledge.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status })),
    );
    const store = TestBed.inject(NotificationStore);

    store.acknowledge("alert-1");

    expect(store.actionErrorKey()).toBe(key);
    expect(store.isActionPending("alert-1")).toBe(false);
  });

  it("does not register a client-side audit entry for attend or close (the backend is authoritative)", () => {
    roles.push("ROLE_DOCTOR");
    const updated = {
      id: 5,
      patientId: 3,
      type: "CARDIAC",
      severity: "HIGH",
      description: "Sintetico",
      status: "ATTENDED",
      triggeredBy: "nurse.synthetic",
      triggeredAt: "2026-11-30T10:00:00",
    };
    api.acknowledge.mockReturnValue(of(updated));
    api.resolve.mockReturnValue(of({ ...updated, status: "CLOSED" }));
    const store = TestBed.inject(NotificationStore);

    store.acknowledge("5");
    store.resolve("5", "Motivo");

    expect(audit.register).not.toHaveBeenCalled();
  });
});

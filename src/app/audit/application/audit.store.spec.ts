import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { NEVER, of } from "rxjs";
import { AuthStore } from "@iam/application/auth.store";
import { User, UserRole } from "@iam/domain/model/user.entity";
import { AuditAction } from "../domain/model/audit-log.entity";
import { AuditApiEndpoint } from "../infrastructure/audit-api-endpoint";
import { AuditStore } from "./audit.store";

describe("AuditStore clinical registration", () => {
  let roles: UserRole[];
  let api: {
    create: ReturnType<typeof vi.fn>;
    getPage: ReturnType<typeof vi.fn>;
    exportPdf: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    roles = [];
    api = {
      create: vi.fn(() => NEVER),
      getPage: vi.fn(() => NEVER),
      exportPdf: vi.fn(() => NEVER),
    };

    TestBed.configureTestingModule({
      providers: [
        AuditStore,
        { provide: AuditApiEndpoint, useValue: api },
        {
          provide: AuthStore,
          useValue: {
            user: signal(new User("7", "clinical.user", roles)).asReadonly(),
            hasAnyRole: (allowedRoles: UserRole[]) =>
              allowedRoles.some((role) => roles.includes(role)),
          },
        },
      ],
    });
  });

  it.each<UserRole>(["ROLE_NURSE", "ROLE_DOCTOR", "ROLE_ADMIN"])(
    "registers an audit entry for %s",
    (role) => {
      roles.push(role);
      const store = TestBed.inject(AuditStore);

      store.register(AuditAction.CLINICAL_EVENT_REGISTERED, "Created event");

      expect(api.create).toHaveBeenCalledTimes(1);
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({
          performedBy: "clinical.user",
          entityType: "CLINICAL_EVENT",
          actionType: "CREATE",
        }),
      );
    },
  );

  it("links the audit entry to the real entity id and patient when they are known", () => {
    roles.push("ROLE_NURSE");
    const store = TestBed.inject(AuditStore);

    store.register(AuditAction.ALERT_CREATED, "Alerta sintetica", {
      entityId: "41",
      patientId: "7",
    });

    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: "ALERT",
        entityId: "41",
        patientId: 7,
        actionType: "ALERT_TRIGGERED",
      }),
    );
  });

  it("does not register an audit entry without a clinical role", () => {
    const store = TestBed.inject(AuditStore);

    store.register(AuditAction.CLINICAL_EVENT_REGISTERED, "Created event");

    expect(api.create).not.toHaveBeenCalled();
  });

  it("reloads the audit list after a successful PDF export", () => {
    roles.push("ROLE_DOCTOR");
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    api.exportPdf.mockReturnValue(of(new Blob(["%PDF"])));
    const store = TestBed.inject(AuditStore);

    store.exportPdf();

    expect(api.exportPdf).toHaveBeenCalledTimes(1);
    expect(api.getPage).toHaveBeenCalledTimes(1);
    expect(store.exportingPdf()).toBe(false);
  });

  it("does not export the audit PDF without a doctor or admin role", () => {
    roles.push("ROLE_NURSE");
    const store = TestBed.inject(AuditStore);

    store.exportPdf();

    expect(api.exportPdf).not.toHaveBeenCalled();
  });

  // WEB-07: paging, server-side filters and chronological order.
  it("loads one server page with the filters and exposes the real total", () => {
    roles.push("ROLE_DOCTOR");
    api.getPage.mockReturnValue(
      of({
        content: [
          { id: 7, entityType: "ALERT", entityId: "1", actionType: "UPDATE", performedBy: "doctor.a", performedAt: "2026-11-30T10:00:00Z" },
          { id: 9, entityType: "ALERT", entityId: "1", actionType: "UPDATE", performedBy: "doctor.a", performedAt: "2026-11-30T10:00:00Z" },
          { id: 8, entityType: "ALERT", entityId: "2", actionType: "UPDATE", performedBy: "doctor.a", performedAt: "2026-11-30T11:00:00Z" },
        ],
        page: 1,
        size: 20,
        totalElements: 43,
        totalPages: 3,
        last: false,
      }),
    );
    const store = TestBed.inject(AuditStore);

    store.loadLogs(
      { actionType: "UPDATE", entityType: "ALERT", performedBy: " doctor.a ", from: "2026-11-01", to: "2026-11-30" },
      1,
    );

    const query = api.getPage.mock.calls[0][0];
    expect(query).toEqual(
      expect.objectContaining({ page: 1, size: 20, actionType: "UPDATE", entityType: "ALERT", performedBy: "doctor.a" }),
    );
    expect(new Date(query.from).getTime()).toBeLessThan(new Date(query.to).getTime());
    expect(store.totalElements()).toBe(43);
    expect(store.totalPages()).toBe(3);
    expect(store.hasPrevious()).toBe(true);
    expect(store.hasNext()).toBe(true);
    // newest first; same timestamp -> higher id first
    expect(store.logs().map((log) => log.id)).toEqual(["8", "9", "7"]);
  });

  it("does not send a client timestamp when registering an entry", () => {
    roles.push("ROLE_NURSE");
    const store = TestBed.inject(AuditStore);

    store.register(AuditAction.CLINICAL_EVENT_REGISTERED, "Created event");

    expect(api.create.mock.calls[0][0]).not.toHaveProperty("performedAt");
  });
});

import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { environment } from "@environments/environment";
import { AuditStore } from "@audit/application/audit.store";
import { AuthStore } from "@iam/application/auth.store";
import { User, UserRole } from "@iam/domain/model/user.entity";
import { PatientStore } from "@patient/application/patient.store";
import { AlertResponse } from "../../../infrastructure/alert-response";
import { AlertListComponent } from "./alert-list";

/**
 * DOM tests for the alert list (EC-07 / TB-US-07 / TB-US-08).
 * Real component + real NotificationStore + real NotificationApiEndpoint over
 * HttpTestingController, so the exact HTTP requests are asserted.
 * All data is synthetic.
 */
describe("AlertListComponent attend and confirmed closure", () => {
  const alertsUrl = `${environment.apiBaseUrl}/alerts`;
  let fixture: ComponentFixture<AlertListComponent>;
  let http: HttpTestingController;
  let roles: UserRole[];
  let audit: { register: ReturnType<typeof vi.fn> };

  function alertResponse(overrides: Partial<AlertResponse> = {}): AlertResponse {
    return {
      id: 41,
      patientId: 7,
      type: "CARDIAC",
      severity: "CRITICAL",
      description: "Sintetico: FC 150 lpm",
      status: "OPEN",
      triggeredBy: "nurse.synthetic",
      triggeredAt: "2026-11-30T10:00:00",
      ...overrides,
    };
  }

  function setup(userRoles: UserRole[], initial: AlertResponse[]): HTMLElement {
    roles = userRoles;
    audit = { register: vi.fn() };
    TestBed.configureTestingModule({
      imports: [AlertListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTranslateService(),
        { provide: AuditStore, useValue: audit },
        {
          provide: PatientStore,
          useValue: {
            patients: signal([]).asReadonly(),
            loadPatients: vi.fn(),
          },
        },
        {
          provide: AuthStore,
          useValue: {
            user: signal(new User("1", "synthetic.user", roles)).asReadonly(),
            hasAnyRole: (allowed: UserRole[]) =>
              allowed.some((role) => roles.includes(role)),
          },
        },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AlertListComponent);
    fixture.detectChanges();
    http.expectOne({ method: "GET", url: alertsUrl }).flush(initial);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function query<T extends HTMLElement>(root: HTMLElement, testId: string): T | null {
    return root.querySelector<T>(`[data-testid="${testId}"]`);
  }

  function statusOf(root: HTMLElement, id: number): string | null {
    return (
      root
        .querySelector(`[data-alert-id="${id}"] [data-status]`)
        ?.getAttribute("data-status") ?? null
    );
  }

  function typeReason(root: HTMLElement, value: string): void {
    const textarea = query<HTMLTextAreaElement>(root, "resolution-notes")!;
    textarea.value = value;
    textarea.dispatchEvent(new Event("input"));
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
  });

  // Frontend 1, 2, 3
  it("Attend sends PATCH /attend, shows a processing indicator and turns the card from OPEN to ATTENDED", () => {
    const root = setup(["ROLE_NURSE"], [alertResponse()]);
    expect(statusOf(root, 41)).toBe("OPEN");

    query<HTMLButtonElement>(root, "attend-button")!.click();
    fixture.detectChanges();

    const request = http.expectOne(`${alertsUrl}/41/attend`);
    expect(request.request.method).toBe("PATCH");
    expect(request.request.body).toEqual({});

    const pendingButton = query<HTMLButtonElement>(root, "attend-button")!;
    expect(pendingButton.disabled).toBe(true);
    expect(pendingButton.getAttribute("aria-busy")).toBe("true");
    expect(pendingButton.textContent).toContain("alerts.processing");

    request.flush(
      alertResponse({
        status: "ATTENDED",
        attendedBy: "nurse.synthetic",
        attendedAt: "2026-11-30T10:05:00",
      }),
    );
    fixture.detectChanges();

    expect(statusOf(root, 41)).toBe("ATTENDED");
    expect(query(root, "attend-button")).toBeNull();
    expect(root.textContent).toContain("nurse.synthetic");
    expect(query(root, "alert-action-notice")?.textContent).toContain(
      "alerts.attendSuccess",
    );
    // The backend writes the audit entry; the client must not duplicate it.
    expect(audit.register).not.toHaveBeenCalled();
  });

  // Frontend 4
  it("shows an understandable error and keeps the alert OPEN when the server fails", () => {
    const root = setup(["ROLE_NURSE"], [alertResponse()]);

    query<HTMLButtonElement>(root, "attend-button")!.click();
    http
      .expectOne(`${alertsUrl}/41/attend`)
      .flush(
        { detail: "Unexpected error" },
        { status: 500, statusText: "Internal Server Error" },
      );
    fixture.detectChanges();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      "alerts.actionFailed",
    );
    expect(statusOf(root, 41)).toBe("OPEN");
    expect(query<HTMLButtonElement>(root, "attend-button")!.disabled).toBe(false);
  });

  // Frontend 5, 6
  it("Resolve opens the confirmation dialog with the alert identification and Confirm disabled without a reason", () => {
    const root = setup(["ROLE_DOCTOR"], [alertResponse({ status: "ATTENDED" })]);

    query<HTMLButtonElement>(root, "resolve-button")!.click();
    fixture.detectChanges();

    const dialog = query(root, "close-alert-dialog");
    expect(dialog).not.toBeNull();
    expect(dialog!.getAttribute("role")).toBe("dialog");
    expect(query(root, "close-alert-identification")?.textContent).toContain("#41");
    expect(query(root, "cancel-closure")).not.toBeNull();

    const confirm = query<HTMLButtonElement>(root, "confirm-closure")!;
    expect(confirm.disabled).toBe(true);

    typeReason(root, "     ");
    expect(query<HTMLButtonElement>(root, "confirm-closure")!.disabled).toBe(true);

    typeReason(root, "x".repeat(256));
    expect(query<HTMLButtonElement>(root, "confirm-closure")!.disabled).toBe(true);
    expect(dialog!.textContent).toContain("alerts.resolutionTooLong");

    typeReason(root, "Ritmo sinusal recuperado");
    expect(query<HTMLButtonElement>(root, "confirm-closure")!.disabled).toBe(false);

    // Opening and typing never sends anything.
    http.expectNone(`${alertsUrl}/41/close`);
  });

  // Frontend 7
  it("Cancel closes the dialog without any request and keeps the alert ATTENDED", () => {
    const root = setup(["ROLE_DOCTOR"], [alertResponse({ status: "ATTENDED" })]);

    query<HTMLButtonElement>(root, "resolve-button")!.click();
    fixture.detectChanges();
    typeReason(root, "Motivo que no se enviara");
    query<HTMLButtonElement>(root, "cancel-closure")!.click();
    fixture.detectChanges();

    expect(query(root, "close-alert-dialog")).toBeNull();
    http.expectNone(`${alertsUrl}/41/close`);
    expect(statusOf(root, 41)).toBe("ATTENDED");
    expect(query(root, "resolve-button")).not.toBeNull();
  });

  // Frontend 8, 9
  it("Confirm sends only the trimmed reason, disables itself while processing and the alert ends CLOSED", () => {
    const root = setup(["ROLE_DOCTOR"], [alertResponse({ status: "ATTENDED" })]);

    query<HTMLButtonElement>(root, "resolve-button")!.click();
    fixture.detectChanges();
    typeReason(root, "   Saturacion normalizada   ");
    query<HTMLButtonElement>(root, "confirm-closure")!.click();
    fixture.detectChanges();

    const request = http.expectOne(`${alertsUrl}/41/close`);
    expect(request.request.method).toBe("PATCH");
    expect(request.request.body).toEqual({
      resolutionNotes: "Saturacion normalizada",
    });
    expect(request.request.body).not.toHaveProperty("closedBy");

    const confirm = query<HTMLButtonElement>(root, "confirm-closure")!;
    expect(confirm.disabled).toBe(true);
    expect(confirm.textContent).toContain("alerts.processing");
    expect(query<HTMLButtonElement>(root, "cancel-closure")!.disabled).toBe(true);

    // A second click while processing cannot send a duplicate request.
    confirm.click();
    http.expectNone(`${alertsUrl}/41/close`);

    request.flush(
      alertResponse({
        status: "CLOSED",
        attendedBy: "nurse.synthetic",
        closedBy: "doctor.synthetic",
        closedAt: "2026-11-30T10:20:00",
        resolutionNotes: "Saturacion normalizada",
      }),
    );
    fixture.detectChanges();

    expect(query(root, "close-alert-dialog")).toBeNull();
    expect(query(root, "alert-action-notice")?.textContent).toContain(
      "alerts.closeSuccess",
    );
    expect(audit.register).not.toHaveBeenCalled();

    // Closed alerts leave the active list and appear under the "Closed" filter.
    expect(root.querySelector('[data-alert-id="41"]')).toBeNull();
    const closedFilter = Array.from(
      root.querySelectorAll<HTMLButtonElement>(".filter-btn"),
    ).find((button) => button.textContent?.includes("alerts.closed"))!;
    closedFilter.click();
    fixture.detectChanges();

    expect(statusOf(root, 41)).toBe("CLOSED");
    const card = root.querySelector('[data-alert-id="41"]')!;
    expect(card.textContent).toContain("doctor.synthetic");
    expect(card.textContent).toContain("Saturacion normalizada");
  });

  it("keeps the dialog open and shows the error when the closure fails", () => {
    const root = setup(["ROLE_DOCTOR"], [alertResponse({ status: "ATTENDED" })]);

    query<HTMLButtonElement>(root, "resolve-button")!.click();
    fixture.detectChanges();
    typeReason(root, "Motivo valido");
    query<HTMLButtonElement>(root, "confirm-closure")!.click();
    http
      .expectOne(`${alertsUrl}/41/close`)
      .flush({}, { status: 500, statusText: "Internal Server Error" });
    fixture.detectChanges();

    expect(query(root, "close-alert-dialog")).not.toBeNull();
    expect(query(root, "close-alert-error")?.textContent).toContain(
      "alerts.actionFailed",
    );
    expect(statusOf(root, 41)).toBe("ATTENDED");
    expect(query<HTMLButtonElement>(root, "confirm-closure")!.disabled).toBe(false);
  });

  // Frontend 10
  it("a nurse does not see the closure action and cannot open the dialog", () => {
    const root = setup(["ROLE_NURSE"], [alertResponse({ status: "ATTENDED" })]);

    expect(query(root, "resolve-button")).toBeNull();
    expect(root.textContent).toContain("alerts.awaitingMedicalClosure");

    fixture.componentInstance.resolve("41");
    fixture.detectChanges();

    expect(query(root, "close-alert-dialog")).toBeNull();
    http.expectNone(`${alertsUrl}/41/close`);
  });

  it.each<UserRole>(["ROLE_DOCTOR", "ROLE_ADMIN"])(
    "%s sees the closure action on an attended alert",
    (role) => {
      const root = setup([role], [alertResponse({ status: "ATTENDED" })]);
      expect(query(root, "resolve-button")).not.toBeNull();
    },
  );

  // WEB-06: one filter per severity, including Low.
  it("filters active alerts by each severity, including Low", () => {
    const root = setup(["ROLE_NURSE"], [
      alertResponse({ id: 1, severity: "CRITICAL" }),
      alertResponse({ id: 2, severity: "HIGH" }),
      alertResponse({ id: 3, severity: "MEDIUM" }),
      alertResponse({ id: 4, severity: "LOW" }),
    ]);
    const ids = () =>
      Array.from(root.querySelectorAll("[data-alert-id]")).map((el) => el.getAttribute("data-alert-id"));
    const click = (label: string) => {
      Array.from(root.querySelectorAll<HTMLButtonElement>(".filter-btn"))
        .find((button) => button.textContent?.trim() === label)!
        .click();
      fixture.detectChanges();
    };

    expect(ids()).toHaveLength(4);
    click("alerts.critical");
    expect(ids()).toEqual(["1"]);
    click("alerts.high");
    expect(ids()).toEqual(["2"]);
    click("alerts.moderate");
    expect(ids()).toEqual(["3"]);
    click("alerts.low");
    expect(ids()).toEqual(["4"]);
  });
});

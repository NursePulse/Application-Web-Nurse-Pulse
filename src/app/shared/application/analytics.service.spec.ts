import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthStore } from "@iam/application/auth.store";
import { User } from "@iam/domain/model/user.entity";
import {
  ANALYTICS_BUFFER_LIMIT,
  ANALYTICS_STORAGE_KEY,
  AnalyticsService,
  toPatientRef,
} from "./analytics.service";

/** WEB-09: tracking-plan events (8.2.8) with channel, role and no personal data. */
describe("AnalyticsService", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthStore,
          useValue: { user: signal(new User("3", "doctor.synthetic", ["ROLE_DOCTOR"])).asReadonly() },
        },
      ],
    });
  });

  it("records the event with channel, role, session and timestamp, and persists it", () => {
    const analytics = TestBed.inject(AnalyticsService);

    analytics.track("alert_attended", { severity: "CRITICAL" });

    const [record] = analytics.events();
    expect(record).toEqual(
      expect.objectContaining({
        event: "alert_attended",
        channel: "web",
        role: "ROLE_DOCTOR",
        properties: { severity: "CRITICAL" },
      }),
    );
    expect(record.session_id).toBeTruthy();
    expect(new Date(record.timestamp).toString()).not.toBe("Invalid Date");
    expect(JSON.parse(localStorage.getItem(ANALYTICS_STORAGE_KEY)!)).toHaveLength(1);
  });

  it("drops properties that could identify a patient", () => {
    const analytics = TestBed.inject(AnalyticsService);

    analytics.track("patient_monitoring_opened", {
      patient_ref: toPatientRef(12),
      patientName: "Real Name",
      documentNumber: "12345678",
      patientId: 12,
    });

    expect(analytics.events()[0].properties).toEqual({ patient_ref: toPatientRef(12) });
  });

  it("uses a stable pseudonymous patient reference that is not the id", () => {
    expect(toPatientRef(12)).toBe(toPatientRef("12"));
    expect(toPatientRef(12)).not.toContain("12");
    expect(toPatientRef(12)).not.toBe(toPatientRef(13));
  });

  it("keeps a bounded buffer and can export and clear it", () => {
    const analytics = TestBed.inject(AnalyticsService);
    for (let i = 0; i < ANALYTICS_BUFFER_LIMIT + 5; i++) analytics.track("alert_list_viewed", { filter: "Todas" });

    expect(analytics.events()).toHaveLength(ANALYTICS_BUFFER_LIMIT);
    expect(JSON.parse(analytics.exportJson())).toHaveLength(ANALYTICS_BUFFER_LIMIT);
    analytics.clear();
    expect(analytics.events()).toHaveLength(0);
  });
});

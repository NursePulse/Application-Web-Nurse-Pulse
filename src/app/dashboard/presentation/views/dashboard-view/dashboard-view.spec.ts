import { signal } from "@angular/core";
import { DashboardViewComponent } from "./dashboard-view";
import { Alert, AlertSeverity, AlertStatus, AlertType } from "@notification/domain/model/alert.entity";
import { modulesForRoles } from "@shared/application/module-access";
import { UserRole } from "@iam/domain/model/user.entity";

/** WEB-02: dashboard KPIs computed from the real data (synthetic fixtures). */
describe("DashboardViewComponent KPIs", () => {
  function alert(id: number, severity: AlertSeverity, status: AlertStatus, triggeredAt = "2026-11-30T10:00:00Z"): Alert {
    return new Alert(String(id), "1", "P", AlertType.CARDIAC, severity, "d", status, "nurse", new Date(triggeredAt));
  }

  function create(alerts: Alert[], roles: UserRole[], auditTotal = 0, auditLogs: { performedAt: Date }[] = []) {
    const component = Object.create(DashboardViewComponent.prototype) as any;
    component.notificationStore = { alerts: signal(alerts).asReadonly() };
    component.auditStore = { totalElements: signal(auditTotal).asReadonly(), logs: signal(auditLogs).asReadonly() };
    component.moduleAccess = { modules: signal(modulesForRoles(roles)).asReadonly() };
    return component;
  }

  const alerts = [
    alert(1, AlertSeverity.CRITICAL, AlertStatus.OPEN),
    alert(2, AlertSeverity.HIGH, AlertStatus.ATTENDED),
    alert(3, AlertSeverity.HIGH, AlertStatus.OPEN),
    alert(4, AlertSeverity.MEDIUM, AlertStatus.OPEN),
    alert(5, AlertSeverity.LOW, AlertStatus.OPEN),
    alert(6, AlertSeverity.CRITICAL, AlertStatus.CLOSED),
  ];

  it("counts open alerts per real severity (HIGH and LOW are no longer 'moderate')", () => {
    const c = create(alerts, ["ROLE_NURSE"]);
    expect(c.criticalAlertsCount()).toBe(1);
    expect(c.highAlertsCount()).toBe(2);
    expect(c.moderateAlertsCount()).toBe(1);
    expect(c.lowAlertsCount()).toBe(1);
  });

  it("uses the server total for audit movements, not the loaded page size", () => {
    const c = create([], ["ROLE_ADMIN"], 437, [{ performedAt: new Date() }]);
    expect(c.auditMovementsCount()).toBe(437);
  });

  it.each<[UserRole, number]>([["ROLE_NURSE", 5], ["ROLE_DOCTOR", 7], ["ROLE_ADMIN", 8]])(
    "shows the modules %s can really open (%i)",
    (role, count) => {
      const c = create([], [role]);
      expect(c.connectedModulesCount()).toBe(count);
      expect(c.connectedModuleLabelKeys()).toHaveLength(count);
    },
  );

  it("returns no last update when there is no activity instead of 'now'", () => {
    expect(create([], ["ROLE_NURSE"]).lastUpdate()).toBeNull();
  });

  it("returns the most recent activity across audit and alerts", () => {
    const c = create([alert(1, AlertSeverity.LOW, AlertStatus.OPEN, "2026-11-30T12:00:00Z")], ["ROLE_ADMIN"], 1, [
      { performedAt: new Date("2026-11-30T09:00:00Z") },
    ]);
    expect(c.lastUpdate()?.toISOString()).toBe("2026-11-30T12:00:00.000Z");
  });
});

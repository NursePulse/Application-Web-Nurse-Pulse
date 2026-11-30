import { modulesForRoles } from "./module-access";

/** WEB-10 / WEB-02: module visibility follows the real role and the backend rules. */
describe("modulesForRoles", () => {
  it("gives nurses the clinical modules without reports, audit or users", () => {
    expect(modulesForRoles(["ROLE_NURSE"])).toEqual([
      "patients",
      "vitalSigns",
      "clinicalEvents",
      "sbar",
      "alerts",
    ]);
  });

  it("gives doctors read access to vital signs and SBAR plus reports and audit, but not users", () => {
    const modules = modulesForRoles(["ROLE_DOCTOR"]);
    expect(modules).toEqual([
      "patients",
      "vitalSigns",
      "clinicalEvents",
      "sbar",
      "alerts",
      "reports",
      "audit",
    ]);
    expect(modules).not.toContain("users");
  });

  it("gives admins every module", () => {
    expect(modulesForRoles(["ROLE_ADMIN"])).toHaveLength(8);
  });

  it("gives nothing without roles", () => {
    expect(modulesForRoles([])).toEqual([]);
  });
});

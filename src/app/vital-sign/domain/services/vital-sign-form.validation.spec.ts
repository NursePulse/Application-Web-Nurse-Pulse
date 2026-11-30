import { VitalSignFormValue, validateVitalSignForm } from "./vital-sign-form.validation";

/** WEB-05: vital-sign form rules aligned with the backend (whole numbers, ranges). */
describe("validateVitalSignForm", () => {
  const valid = (): VitalSignFormValue => ({
    patientId: "1",
    heartRate: 78,
    respiratoryRate: 18,
    systolic: 120,
    diastolic: 80,
    oxygenSaturation: 98,
    temperature: 36.5,
  });

  it("accepts a valid form", () => {
    expect(validateVitalSignForm(valid())).toBeNull();
  });

  it.each<[Partial<VitalSignFormValue>, string]>([
    [{ patientId: "" }, "vitals.validation.patientRequired"],
    [{ heartRate: null }, "vitals.validation.heartRate"],
    [{ heartRate: 78.5 }, "vitals.validation.heartRate"],
    [{ heartRate: 19 }, "vitals.validation.heartRate"],
    [{ respiratoryRate: 81 }, "vitals.validation.respiratoryRate"],
    [{ systolic: 49 }, "vitals.validation.systolic"],
    [{ diastolic: 80.2 }, "vitals.validation.diastolic"],
    [{ systolic: 80, diastolic: 80 }, "vitals.validation.bloodPressure"],
    [{ oxygenSaturation: 101 }, "vitals.validation.oxygen"],
    [{ oxygenSaturation: 97.5 }, "vitals.validation.oxygen"],
    [{ temperature: null }, "vitals.validation.temperature"],
    [{ temperature: 45.1 }, "vitals.validation.temperature"],
    [{ temperature: 36.55 }, "vitals.validation.temperature"],
  ])("rejects %j with %s", (patch, key) => {
    expect(validateVitalSignForm({ ...valid(), ...patch })).toBe(key);
  });
});

import { PatientFormValue, validatePatientForm } from "./patient-form.validation";

/** WEB-05: patient form rules aligned with the backend CreatePatientResource. */
describe("validatePatientForm", () => {
  const today = "2026-11-30";
  const valid = (): PatientFormValue => ({
    firstName: "Paciente",
    lastName: "Sintetico",
    documentNumber: "70000001",
    birthDate: "1980-05-01",
    gender: "F",
    diagnosis: "Caso sintetico",
    roomNumber: "101",
    bedNumber: "A",
    attendingPhysician: "Dr. Sintetico",
    status: "STABLE",
    admissionDate: "2026-11-20",
  });

  it("accepts a valid form", () => {
    expect(validatePatientForm(valid(), today)).toBeNull();
  });

  it.each<[Partial<PatientFormValue>, string]>([
    [{ firstName: "  " }, "patients.validation.required"],
    [{ birthDate: "" }, "patients.validation.required"],
    [{ gender: "" }, "patients.validation.required"],
    [{ firstName: "Ana2" }, "patients.validation.nameFormat"],
    [{ lastName: "x".repeat(81) }, "patients.validation.nameLength"],
    [{ documentNumber: "1234567" }, "patients.validation.document"],
    [{ documentNumber: "123456789012345678901" }, "patients.validation.document"],
    [{ documentNumber: "7000000A" }, "patients.validation.document"],
    [{ birthDate: "1929-12-31" }, "patients.validation.birthDateMin"],
    [{ birthDate: "2026-12-01" }, "patients.validation.birthDateFuture"],
    [{ diagnosis: "d".repeat(181) }, "patients.validation.diagnosisLength"],
    [{ roomNumber: "r".repeat(21) }, "patients.validation.roomBedLength"],
    [{ admissionDate: "2026-12-01" }, "patients.validation.admissionFuture"],
    [{ admissionDate: "1979-01-01" }, "patients.validation.admissionBeforeBirth"],
  ])("rejects %j with %s", (patch, key) => {
    expect(validatePatientForm({ ...valid(), ...patch }, today)).toBe(key);
  });
});

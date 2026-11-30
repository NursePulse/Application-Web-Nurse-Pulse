/** Patient admission/edit form as edited in the UI (dates are yyyy-MM-dd). */
export interface PatientFormValue {
  firstName: string;
  lastName: string;
  documentNumber: string;
  birthDate: string;
  gender: string;
  diagnosis: string;
  roomNumber: string;
  bedNumber: string;
  attendingPhysician: string;
  status: string;
  admissionDate: string;
}

const NAME_PATTERN = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]+$/;
const DOCUMENT_PATTERN = /^[0-9]{8,20}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MIN_BIRTH_DATE = "1930-01-01";

/**
 * Same rules as the backend CreatePatientResource (lengths, letters only, 8-20 digit
 * document, past-or-present dates) plus admission not before birth.
 * Returns the i18n key of the first problem, or null when the form is valid.
 */
export function validatePatientForm(form: PatientFormValue, today: string): string | null {
  const required = [
    form.firstName,
    form.lastName,
    form.documentNumber,
    form.birthDate,
    form.gender,
    form.diagnosis,
    form.roomNumber,
    form.bedNumber,
    form.attendingPhysician,
  ];
  if (required.some((value) => !String(value ?? "").trim())) {
    return "patients.validation.required";
  }
  const firstName = form.firstName.trim();
  const lastName = form.lastName.trim();
  if (!NAME_PATTERN.test(firstName) || !NAME_PATTERN.test(lastName)) {
    return "patients.validation.nameFormat";
  }
  if (firstName.length > 80 || lastName.length > 80) {
    return "patients.validation.nameLength";
  }
  if (!DOCUMENT_PATTERN.test(form.documentNumber.trim())) {
    return "patients.validation.document";
  }
  if (!DATE_PATTERN.test(form.birthDate)) return "patients.validation.birthDateRequired";
  if (form.birthDate < MIN_BIRTH_DATE) return "patients.validation.birthDateMin";
  if (form.birthDate > today) return "patients.validation.birthDateFuture";
  if (form.diagnosis.trim().length > 180) return "patients.validation.diagnosisLength";
  if (form.roomNumber.trim().length > 20 || form.bedNumber.trim().length > 20) {
    return "patients.validation.roomBedLength";
  }
  if (form.admissionDate) {
    if (!DATE_PATTERN.test(form.admissionDate)) return "patients.validation.admissionDate";
    if (form.admissionDate > today) return "patients.validation.admissionFuture";
    if (form.admissionDate < form.birthDate) return "patients.validation.admissionBeforeBirth";
  }
  return null;
}

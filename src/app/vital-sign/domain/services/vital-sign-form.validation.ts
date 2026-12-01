export interface VitalSignFormValue {
  patientId: string;
  heartRate: number | null;
  respiratoryRate: number | null;
  systolic: number | null;
  diastolic: number | null;
  oxygenSaturation: number | null;
  temperature: number | null;
  observations?: string | null;
}

/** Same limit the backend enforces on CreateVitalSignRecordResource.observations (EC-03). */
export const OBSERVATIONS_MAX_LENGTH = 1000;

function isWholeNumberIn(value: number | null, min: number, max: number): boolean {
  if (value === null || value === undefined || (value as unknown) === "") return false;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max;
}

/**
 * Same ranges as the backend CreateVitalSignRecordResource. Heart rate, respiratory
 * rate, pressures and SpO2 must be whole numbers (the backend stores Integer and would
 * silently truncate decimals); temperature allows one decimal.
 * Returns the i18n key of the first problem, or null when valid.
 */
export function validateVitalSignForm(form: VitalSignFormValue): string | null {
  if (!form.patientId) return "vitals.validation.patientRequired";
  if (!isWholeNumberIn(form.heartRate, 20, 250)) return "vitals.validation.heartRate";
  if (!isWholeNumberIn(form.respiratoryRate, 5, 80)) return "vitals.validation.respiratoryRate";
  if (!isWholeNumberIn(form.systolic, 50, 260)) return "vitals.validation.systolic";
  if (!isWholeNumberIn(form.diastolic, 30, 180)) return "vitals.validation.diastolic";
  if (Number(form.systolic) <= Number(form.diastolic)) return "vitals.validation.bloodPressure";
  if (!isWholeNumberIn(form.oxygenSaturation, 0, 100)) return "vitals.validation.oxygen";
  const t = form.temperature;
  if (t === null || t === undefined || (t as unknown) === "") return "vitals.validation.temperature";
  const n = Number(t);
  if (Number.isNaN(n) || n < 30 || n > 45 || Math.abs(Math.round(n * 10) - n * 10) > 1e-9) {
    return "vitals.validation.temperature";
  }
  if ((form.observations?.length ?? 0) > OBSERVATIONS_MAX_LENGTH) {
    return "vitals.validation.observationsTooLong";
  }
  return null;
}

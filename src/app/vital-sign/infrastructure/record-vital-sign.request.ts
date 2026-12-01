export interface RecordVitalSignRequest {
  patientId: number;
  heartRate: number;
  respiratoryRate: number;
  systolicPressure: number;
  diastolicPressure: number;
  oxygenSaturation: number;
  temperature: number;
  recordedAt?: string;
  observations?: string;
}

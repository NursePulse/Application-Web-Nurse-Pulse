export type SbarStatus =
  | "PENDING"
  | "ACKNOWLEDGED"
  | "COMPLETED"
  | "CANCELLED"
  | string;

export class SbarTransfer {
  constructor(
    public readonly id: string,
    public readonly patientId: string,
    public readonly patientName: string,
    public readonly sourceNurseId: string,
    public readonly sourceNurseName: string,
    public readonly targetNurseId: string,
    public readonly targetNurseName: string,
    public readonly situation: string,
    public readonly background: string,
    public readonly assessment: string,
    public readonly recommendation: string,
    public readonly transferredAt: Date,
    public readonly status: SbarStatus = "PENDING",
    public readonly additionalNotes?: string | null,
  ) {}

  /** i18n key for the status label (sbar.status.*). */
  get statusKey(): string {
    return `sbar.status.${String(this.status).toLowerCase()}`;
  }

  get statusLabel(): string {
    const labels: Record<string, string> = {
      PENDING: "Pendiente",
      ACKNOWLEDGED: "Atendido",
      COMPLETED: "Completado",
      CANCELLED: "Cancelado",
    };

    return labels[this.status] ?? this.status;
  }

  get canAcknowledge(): boolean {
    return this.status === "PENDING";
  }
}

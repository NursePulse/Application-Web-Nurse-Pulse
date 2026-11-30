import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { environment } from "@environments/environment";
import {
  AlertResponse,
  CloseAlertRequest,
  CreateAlertRequest,
} from "./alert-response";

@Injectable({ providedIn: "root" })
export class NotificationApiEndpoint {
  private readonly baseUrl = `${environment.apiBaseUrl}/alerts`;

  constructor(private http: HttpClient) {}

  getAll(): Observable<AlertResponse[]> {
    return this.http.get<AlertResponse[]>(this.baseUrl);
  }

  getByPatientId(patientId: string): Observable<AlertResponse[]> {
    return this.http.get<AlertResponse[]>(
      `${this.baseUrl}/patients/${patientId}`,
    );
  }

  create(request: CreateAlertRequest): Observable<AlertResponse> {
    return this.http.post<AlertResponse>(this.baseUrl, request);
  }

  /**
   * OPEN -> ATTENDED. The body is intentionally empty: the backend takes the
   * actor (attendedBy) and the timestamp from the authenticated session.
   */
  acknowledge(id: string): Observable<AlertResponse> {
    return this.http.patch<AlertResponse>(`${this.baseUrl}/${id}/attend`, {});
  }

  resolve(
    id: string,
    note = "Alerta cerrada desde seguimiento clínico.",
  ): Observable<AlertResponse> {
    const request: CloseAlertRequest = {
      resolutionNotes: note,
    };

    return this.http.patch<AlertResponse>(
      `${this.baseUrl}/${id}/close`,
      request,
    );
  }
}

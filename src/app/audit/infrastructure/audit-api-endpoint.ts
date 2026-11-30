import { Injectable } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { map, Observable } from "rxjs";
import { environment } from "@environments/environment";
import {
  AuditLogPageResponse,
  AuditLogResponse,
  CreateAuditLogRequest,
} from "./audit-log-response";

/** Server-side filters supported by GET /audit-logs (exact match, see backend spec). */
export interface AuditLogQuery {
  page?: number | null;
  size?: number | null;
  actionType?: string | null;
  entityType?: string | null;
  performedBy?: string | null;
  /** ISO-8601 instant, inclusive. */
  from?: string | null;
  /** ISO-8601 instant, inclusive. */
  to?: string | null;
}

export function toAuditParams(query: AuditLogQuery = {}): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === "") continue;
    params = params.set(key, String(value));
  }
  return params;
}

@Injectable({ providedIn: "root" })
export class AuditApiEndpoint {
  private readonly baseUrl = `${environment.apiBaseUrl}/audit-logs`;

  constructor(private http: HttpClient) {}

  /** One page of audit entries, newest first (the backend sorts by performedAt DESC). */
  getPage(query: AuditLogQuery = {}): Observable<AuditLogPageResponse> {
    return this.http
      .get<AuditLogPageResponse | AuditLogResponse[]>(this.baseUrl, {
        params: toAuditParams({ page: 0, size: 20, ...query }),
      })
      .pipe(
        map((response) =>
          Array.isArray(response)
            ? {
                content: response,
                page: 0,
                size: response.length,
                totalElements: response.length,
                totalPages: 1,
                last: true,
              }
            : response,
        ),
      );
  }

  create(request: CreateAuditLogRequest): Observable<AuditLogResponse> {
    return this.http.post<AuditLogResponse>(this.baseUrl, request);
  }

  /** Exports the same filtered listing as PDF (the backend caps it at 200 entries). */
  exportPdf(query: AuditLogQuery = {}): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/export/pdf`, {
      responseType: "blob",
      params: toAuditParams({ ...query, page: null, size: null } as AuditLogQuery),
    });
  }
}

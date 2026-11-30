import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { environment } from "@environments/environment";
import { NotificationApiEndpoint } from "./notification-api-endpoint";

describe("NotificationApiEndpoint contract with the backend", () => {
  const alertsUrl = `${environment.apiBaseUrl}/alerts`;
  let api: NotificationApiEndpoint;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(NotificationApiEndpoint);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("attends with PATCH and a JSON body that carries no actor", () => {
    api.acknowledge("12").subscribe();

    const request = http.expectOne(`${alertsUrl}/12/attend`);
    expect(request.request.method).toBe("PATCH");
    expect(request.request.body).toEqual({});
    request.flush({});
  });

  it("closes with PATCH sending only the trimmed resolution notes", () => {
    api.resolve("12", "  Paciente estable  ").subscribe();

    const request = http.expectOne(`${alertsUrl}/12/close`);
    expect(request.request.method).toBe("PATCH");
    expect(request.request.body).toEqual({ resolutionNotes: "Paciente estable" });
    request.flush({});
  });
});

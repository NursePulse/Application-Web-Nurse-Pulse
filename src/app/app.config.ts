import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from "@angular/core";
import { provideRouter } from "@angular/router";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { catchError, of } from "rxjs";
import { authInterceptor } from "@iam/infrastructure/auth.interceptor";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { provideTranslateHttpLoader } from "@ngx-translate/http-loader";

import { routes } from "./app.routes";

const NURSE_PULSE_LANGUAGE_KEY = "nurse-pulse-language";
type AppLanguage = "es" | "en";

/** Default language required by the course statement (en_US). */
export const DEFAULT_LANGUAGE: AppLanguage = "en";

/**
 * Returns the language the user picked before (ES/EN selector) or English.
 * A stored "es" choice is still honoured, so the selector keeps working.
 */
export function getStoredLanguage(): AppLanguage {
  let stored: string | null;
  try {
    stored = localStorage.getItem(NURSE_PULSE_LANGUAGE_KEY);
  } catch {
    stored = null;
  }
  return stored === "en" || stored === "es" ? stored : DEFAULT_LANGUAGE;
}

function initializeLanguage() {
  const translate = inject(TranslateService);
  const language = getStoredLanguage();
  translate.addLangs(["es", "en"]);
  document.documentElement.lang = language;
  return translate.use(language).pipe(
    catchError((error: unknown) => {
      console.error("Could not load the selected language.", error);
      return of(null);
    }),
  );
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideTranslateService({
      loader: provideTranslateHttpLoader({
        prefix: "i18n/",
        suffix: ".json",
      }),
      fallbackLang: DEFAULT_LANGUAGE,
      lang: DEFAULT_LANGUAGE,
    }),
    provideAppInitializer(initializeLanguage),
  ],
};

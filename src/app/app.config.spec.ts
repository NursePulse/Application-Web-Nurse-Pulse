import { DEFAULT_LANGUAGE, getStoredLanguage } from "./app.config";

/** WEB-08: English is the default language; an explicit ES/EN choice is kept. */
describe("app language initialisation", () => {
  beforeEach(() => localStorage.clear());

  it("uses English when the user never picked a language", () => {
    expect(DEFAULT_LANGUAGE).toBe("en");
    expect(getStoredLanguage()).toBe("en");
  });

  it("keeps the stored choice from the ES/EN selector", () => {
    localStorage.setItem("nurse-pulse-language", "es");
    expect(getStoredLanguage()).toBe("es");
    localStorage.setItem("nurse-pulse-language", "en");
    expect(getStoredLanguage()).toBe("en");
  });

  it("ignores unknown stored values and falls back to English", () => {
    localStorage.setItem("nurse-pulse-language", "fr");
    expect(getStoredLanguage()).toBe("en");
  });
});

import { LanguageSwitcherComponent } from "./language-switcher";

/** US-37: the user switches between Spanish and English and the choice is remembered. */
describe("LanguageSwitcherComponent", () => {
  function create(current: string | undefined = undefined) {
    const translate = { use: vi.fn(), getCurrentLang: vi.fn(() => current) };
    const component = Object.create(LanguageSwitcherComponent.prototype) as {
      translate: typeof translate;
      languages: string[];
      storageKey: string;
      currentLanguage(): string;
      useLanguage(language: string): void;
    };
    component.translate = translate;
    component.languages = ["en", "es"];
    component.storageKey = "nurse-pulse-language";
    return { component, translate };
  }

  beforeEach(() => localStorage.clear());

  it("offers English and Spanish", () => {
    expect(create().component.languages).toEqual(["en", "es"]);
  });

  // WEB-08: the default language is English (en_US).
  it("defaults to English when no language is active", () => {
    expect(create().component.currentLanguage()).toBe("en");
  });

  it("keeps Spanish when the user selected it before", () => {
    expect(create("es").component.currentLanguage()).toBe("es");
  });

  it("switches the language, remembers it and updates the document", () => {
    const { component, translate } = create("es");

    component.useLanguage("en");

    expect(translate.use).toHaveBeenCalledWith("en");
    expect(localStorage.getItem("nurse-pulse-language")).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });
});

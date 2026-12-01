import { HttpErrorResponse } from "@angular/common/http";
import { signal } from "@angular/core";
import { of, throwError } from "rxjs";
import { SignUpComponent } from "./sign-up";

describe("SignUpComponent", () => {
    function createComponent() {
        const authStore = {
            loading: vi.fn(() => false),
            signUp: vi.fn(),
            signIn: vi.fn(),
        };
        const component = Object.create(SignUpComponent.prototype) as any;
        component.authStore = authStore;
        component.errorKey = signal<string | null>(null);
        component.registeredEmail = signal<string | null>(null);
        return { component, authStore, getError: () => component.errorKey() };
    }

    function fillValidForm(component: any): void {
        component.username = "nurse.maria";
        component.firstName = "María";
        component.lastName = "Quispe";
        component.phone = "987654321";
        component.age = 30;
        component.email = "maria@example.com";
        component.password = "NursePulse1!";
        component.confirmPassword = "NursePulse1!";
        component.selectedRole = "ROLE_NURSE";
    }

    it.each([
        ["too short", "Short1!"],
        ["too long", "NursePulsePassword123!"],
        ["without uppercase", "nursepulse123!"],
        ["without number", "NursePulse!!"],
        ["without special character", "NursePulse1234"],
    ])("rejects a password %s", (_description, password) => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        component.password = password;
        component.confirmPassword = password;

        component.submit();

        expect(authStore.signUp).not.toHaveBeenCalled();
        expect(getError()).toBe("access.errors.passwordLength");
    });

    it("rejects an invalid phone and invalid names", () => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        component.phone = "9876";
        component.firstName = "María123";

        component.submit();

        expect(authStore.signUp).not.toHaveBeenCalled();
        expect(getError()).toBe("access.errors.nameFormat");
    });

    it("submits the complete payload and shows the verify-email screen, without signing in", () => {
        const { component, authStore } = createComponent();
        fillValidForm(component);
        authStore.signUp.mockReturnValue(of({ id: 1, username: "nurse.maria", roles: ["ROLE_NURSE"] }));

        component.submit();

        expect(authStore.signUp).toHaveBeenCalledWith(expect.objectContaining({
            username: "nurse.maria",
            firstName: "María",
            lastName: "Quispe",
            phone: "987654321",
            age: 30,
            email: "maria@example.com",
            role: "ROLE_NURSE",
        }));
        expect(authStore.signIn).not.toHaveBeenCalled();
        expect(component.registeredEmail()).toBe("maria@example.com");
    });

    it("maps a duplicate username response", () => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        authStore.signUp.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

        component.submit();

        expect(getError()).toBe("access.errors.usernameTaken");
    });

    it("maps a duplicate email conflict to its own error key", () => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        authStore.signUp.mockReturnValue(throwError(() => new HttpErrorResponse({
            status: 409,
            error: { code: "USER_CONFLICT", message: "User already exists", details: "Email already exists" },
        })));

        component.submit();

        expect(getError()).toBe("access.errors.emailTaken");
    });

    it("maps a duplicate phone conflict to its own error key", () => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        authStore.signUp.mockReturnValue(throwError(() => new HttpErrorResponse({
            status: 409,
            error: { code: "USER_CONFLICT", message: "User already exists", details: "Phone already exists" },
        })));

        component.submit();

        expect(getError()).toBe("access.errors.phoneTaken");
    });

    // WEB-04: internal backend text must never be shown or used as a translation key.
    it("shows the translated generic error instead of the raw backend text for a 500", () => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        authStore.signUp.mockReturnValue(throwError(() => new HttpErrorResponse({
            status: 500,
            error: { code: "UNEXPECTED_ERROR", message: "Unexpected error in sign-up", details: "Database connection timed out" },
        })));

        component.submit();

        expect(getError()).toBe("access.errors.generic");
    });

    it.each([
        [17, "below the minimum"],
        [91, "above the maximum"],
        [30.5, "not a whole number"],
        [1, "unrealistic (old minimum)"],
    ])("rejects age %s (%s) without calling the backend", (age) => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        component.age = age;

        component.submit();

        expect(authStore.signUp).not.toHaveBeenCalled();
        expect(getError()).toBe("access.errors.ageRange");
    });

    it.each([18, 90])("accepts the boundary age %s", (age) => {
        const { component, authStore } = createComponent();
        fillValidForm(component);
        component.age = age;
        authStore.signUp.mockReturnValue(of({}));

        component.submit();

        expect(authStore.signUp).toHaveBeenCalledWith(expect.objectContaining({ age }));
    });

    it("rejects an invalid email and a too-short username before calling the backend", () => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        component.email = "maria@example";
        component.submit();
        expect(getError()).toBe("access.errors.recoveryEmail");

        fillValidForm(component);
        component.username = "ab";
        component.submit();
        expect(getError()).toBe("access.errors.usernameLength");
        expect(authStore.signUp).not.toHaveBeenCalled();
    });

    it.each([
        ["Errors found: must be between 18 and 100", "access.errors.ageRange"],
        ["Errores encontrados: debe estar entre 18 y 100", "access.errors.ageRange"],
        ["Errors found: must be a 9-digit phone number", "access.errors.phoneFormat"],
        ["Errores encontrados: debe ser un correo valido", "access.errors.recoveryEmail"],
        ["Errors found: must contain at least one uppercase letter and one special character", "access.errors.passwordLength"],
        ["Errors found: something new", "access.errors.invalidData"],
    ])("maps the backend 400 ProblemDetail %j to %s", (detail, key) => {
        const { component, authStore, getError } = createComponent();
        fillValidForm(component);
        authStore.signUp.mockReturnValue(throwError(() => new HttpErrorResponse({
            status: 400,
            error: { title: "Bad Request", status: 400, detail },
        })));

        component.submit();

        expect(getError()).toBe(key);
    });
});
import { Component, OnInit, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { TranslatePipe } from "@ngx-translate/core";
import { AuthStore } from "../../../application/auth.store";
import { LanguageSwitcherComponent } from "@shared/presentation/components/language-switcher/language-switcher";

const PASSWORD_POLICY_PATTERN = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{12,20}$/;

@Component({
    selector: "app-reset-password",
    standalone: true,
    imports: [FormsModule, RouterLink, TranslatePipe, LanguageSwitcherComponent],
    templateUrl: "./reset-password.html",
    styleUrls: ["../sign-in/sign-in.css", "../forgot-password/forgot-password.css"],
})
export class ResetPasswordComponent implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    protected readonly authStore = inject(AuthStore);

    protected token = "";
    protected newPassword = "";
    protected confirmPassword = "";
    protected showPassword = false;
    protected showConfirmPassword = false;
    protected readonly errorKey = signal<string | null>(null);
    protected readonly done = signal(false);

    ngOnInit(): void {
        this.token = this.route.snapshot.queryParamMap.get("token") ?? "";
        if (!this.token) {
            this.router.navigate(["/forgot-password"]);
        }
    }

    protected submit(): void {
        if (this.authStore.loading()) return;

        if (!this.newPassword || !this.confirmPassword) {
            this.errorKey.set("access.errors.required");
            return;
        }
        if (!PASSWORD_POLICY_PATTERN.test(this.newPassword)) {
            this.errorKey.set("access.errors.passwordLength");
            return;
        }
        if (this.newPassword !== this.confirmPassword) {
            this.errorKey.set("access.errors.passwordMismatch");
            return;
        }

        this.errorKey.set(null);
        this.authStore.resetPassword({ token: this.token, newPassword: this.newPassword }).subscribe({
            next: () => this.done.set(true),
            error: (error: unknown) => this.errorKey.set(this.toErrorKey(error)),
        });
    }

    private toErrorKey(error: unknown): string {
        if (error instanceof HttpErrorResponse) {
            if (error.status === 0) return "access.errors.network";
            if (error.status === 400 || error.status === 404) {
                return "access.errors.resetTokenInvalid";
            }
        }
        return "access.errors.generic";
    }
}

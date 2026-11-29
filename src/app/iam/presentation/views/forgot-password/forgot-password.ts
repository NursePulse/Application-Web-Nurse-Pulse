import { Component, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { TranslatePipe } from "@ngx-translate/core";
import { AuthStore } from "../../../application/auth.store";
import { LanguageSwitcherComponent } from "@shared/presentation/components/language-switcher/language-switcher";

@Component({
    selector: "app-forgot-password",
    standalone: true,
    imports: [FormsModule, RouterLink, TranslatePipe, LanguageSwitcherComponent],
    templateUrl: "./forgot-password.html",
    styleUrls: ["../sign-in/sign-in.css", "./forgot-password.css"],
})
export class ForgotPasswordComponent {
    protected readonly authStore = inject(AuthStore);

    protected email = "";
    protected readonly errorKey = signal<string | null>(null);
    protected readonly sent = signal(false);

    protected submit(): void {
        if (this.authStore.loading()) return;

        const email = this.email.trim();
        if (!email) {
            this.errorKey.set("access.errors.recoveryRequired");
            return;
        }
        if (!/^\S+@\S+\.\S+$/.test(email)) {
            this.errorKey.set("access.errors.recoveryEmail");
            return;
        }

        this.errorKey.set(null);
        this.authStore.requestPasswordRecovery({ email }).subscribe({
            // The backend always responds 200 to avoid user enumeration, so the
            // success state only tells the user to check their inbox.
            next: () => this.sent.set(true),
            error: (error: unknown) => {
                if (error instanceof HttpErrorResponse && error.status === 0) {
                    this.errorKey.set("access.errors.network");
                    return;
                }
                this.sent.set(true);
            },
        });
    }

    protected resetForm(): void {
        this.sent.set(false);
        this.errorKey.set(null);
        this.email = "";
    }
}

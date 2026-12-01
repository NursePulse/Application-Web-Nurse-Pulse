import { Component, inject } from "@angular/core";
import { Location } from "@angular/common";
import { TranslatePipe } from "@ngx-translate/core";
import { LanguageSwitcherComponent } from "../../components/language-switcher/language-switcher";

/** Public Terms and Conditions page (WEB-11). Same text as the Landing Page modal. */
@Component({
  selector: "app-terms",
  standalone: true,
  imports: [TranslatePipe, LanguageSwitcherComponent],
  templateUrl: "./terms.html",
  styleUrl: "./terms.css",
})
export class TermsComponent {
  protected readonly sections = [1, 2, 3, 4, 5, 6, 7, 8];

  private readonly location = inject(Location);

  back(): void {
    this.location.back();
  }
}

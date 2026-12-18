import { Component, OnInit, inject, effect, untracked, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../auth.service';
import { CartService } from '../cart.service';
import { CategoryService, Category } from '../category.service';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, NgClass],
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css']
})
export class NavbarComponent implements OnInit {
  auth = inject(AuthService);
  cart = inject(CartService);
  private categoryService = inject(CategoryService);
  private router = inject(Router);

  categories = signal<Category[]>([]);
  menuOpen = signal(false);   // mobile menu
  megaOpen = signal(false);   // "Other Occasions" panel (desktop)

  constructor() {
    // on login: load the cart and the role. on logout: clear both
    effect(() => {
      const user = this.auth.userName();

      untracked(() => {
        if (user) {
          this.cart.load();
          this.auth.refreshRole().subscribe();
        } else {
          this.cart.clear();
          this.auth.isAdmin.set(false);
        }
      });
    });
  }

  ngOnInit() {
    this.categoryService.getTree().subscribe({
      next: tree => this.categories.set(tree),
      error: () => this.categories.set([])
    });
  }

  initials(name: string): string {
    return name.trim().split(/\s+/).slice(0, 2)
      .map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
  }

  openMega()  { this.megaOpen.set(true); }
  closeMega() { this.megaOpen.set(false); }

  toggleMenu() { this.menuOpen.update(v => !v); }
  closeMenu()  { this.menuOpen.set(false); }

  logout() {
    this.closeMenu();
    this.closeMega();
    this.auth.logout();
    this.router.navigate(['/']);
  }
}
import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { CartService } from '../cart.service';
import { ProfileService, ProfileData } from '../profile.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.css']
})
export class ProfileComponent implements OnInit {
  private api = inject(ProfileService);
  private router = inject(Router);
  auth = inject(AuthService);
  cart = inject(CartService);

  data = signal<ProfileData | null>(null);
  loading = signal(true);

  initials = computed(() => {
    const name = this.data()?.user.name ?? '';
    return name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
  });

  recentOrders = computed(() => this.cart.orders().slice(0, 3));
  addresses = computed(() => this.data()?.addresses ?? []);

  // used by the template as "d"
  get d(): ProfileData {
    return this.data()!;
  }

  ngOnInit() {
    this.load();
    this.cart.loadOrders();
  }

  load() {
    this.api.get().subscribe({
      next: d => {
        this.data.set(d);
        this.name = d.user.name;
        this.loading.set(false);
      },
      error: err => {
        this.loading.set(false);
        if (err.status === 401) this.router.navigate(['/login']);
      }
    });
  }

  // ---------- Toast ----------
  toast = signal<{ text: string; ok: boolean } | null>(null);

  private show(text: string, ok = true) {
    this.toast.set({ text, ok });
    setTimeout(() => this.toast.set(null), 3000);
  }

  // ---------- Name ----------
  name = '';
  savingName = false;

  saveName() {
    const n = this.name.trim();
    if (n.length < 2 || n === this.data()?.user.name) return;
    this.savingName = true;
    this.api.updateName(n).subscribe({
      next: res => {
        this.savingName = false;
        this.auth.setName(res.name);
        this.load();
        this.show('Name updated ✓');
      },
      error: err => {
        this.savingName = false;
        this.show(err.error?.message || 'Could not update the name', false);
      }
    });
  }

  // ---------- Password ----------
  pw = { current: '', next: '', confirm: '' };
  savingPw = false;

  get pwValid(): boolean {
    return !!this.pw.current && this.pw.next.length >= 8 && this.pw.next === this.pw.confirm;
  }

  savePassword() {
    if (!this.pwValid) return;
    this.savingPw = true;
    this.api.changePassword(this.pw.current, this.pw.next).subscribe({
      next: () => {
        this.savingPw = false;
        this.pw = { current: '', next: '', confirm: '' };
        this.show('Password changed ✓');
      },
      error: err => {
        this.savingPw = false;
        this.show(err.error?.message || 'Could not change the password', false);
      }
    });
  }

  // ---------- Addresses ----------
  addressOpen = false;
  savingAddress = false;
  address = { street: '', postal_code: '', city: '', country: 'Germany' };

  get addressValid(): boolean {
    const a = this.address;
    return !!(a.street.trim() && a.postal_code.trim() && a.city.trim() && a.country.trim());
  }

  saveAddress() {
    if (!this.addressValid) return;
    this.savingAddress = true;
    this.api.addAddress(this.address).subscribe({
      next: () => {
        this.savingAddress = false;
        this.addressOpen = false;
        this.address = { street: '', postal_code: '', city: '', country: 'Germany' };
        this.load();
        this.show('Address saved ✓');
      },
      error: err => {
        this.savingAddress = false;
        this.show(err.error?.message || 'Could not save the address', false);
      }
    });
  }

  removeAddress(id: number) {
    this.api.deleteAddress(id).subscribe({
      next: () => {
        this.load();
        this.show('Address removed');
      },
      error: () => this.show('Could not remove the address', false)
    });
  }

  // ---------- Misc ----------
  statusClass(status: string): string {
    switch (status) {
      case 'confirmed':  return 'bg-blue-100 text-blue-700';
      case 'processing': return 'bg-purple-100 text-purple-700';
      case 'shipped':    return 'bg-orange-100 text-orange-700';
      case 'delivered':  return 'bg-green-100 text-green-700';
      case 'cancelled':  return 'bg-red-100 text-red-700';
      default:           return 'bg-yellow-100 text-yellow-700';
    }
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/']);
  }
}
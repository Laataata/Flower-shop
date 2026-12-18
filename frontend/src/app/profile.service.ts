import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export interface ProfileUser {
  id: number;
  name: string;
  email: string;
  role: string;
  created_at: string;
}

export interface Address {
  id: number;
  street: string;
  city: string;
  postal_code: string;
  country: string;
}

export interface ProfileData {
  user: ProfileUser;
  stats: { orders: number; spent: number; items: number };
  addresses: Address[];
}

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private http = inject(HttpClient);
  private api = 'http://localhost:3000/api/profile';

  get() {
    return this.http.get<ProfileData>(this.api);
  }

  updateName(name: string) {
    return this.http.put<{ message: string; name: string }>(this.api, { name });
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.http.put<{ message: string }>(`${this.api}/password`, { currentPassword, newPassword });
  }

  addAddress(a: Omit<Address, 'id'>) {
    return this.http.post(`${this.api}/addresses`, a);
  }

  deleteAddress(id: number) {
    return this.http.delete(`${this.api}/addresses/${id}`);
  }
}
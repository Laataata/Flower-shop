import { Injectable, inject, signal, PLATFORM_ID } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { catchError, map, of, tap } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private http = inject(HttpClient);
  private api = 'http://localhost:3000/api';

  userName = signal<string | null>(
    this.isBrowser ? localStorage.getItem('name') : null
  );

  // true only when the server confirms role = 'admin'
  isAdmin = signal(false);

  register(name: string, email: string, password: string) {
    return this.http.post(`${this.api}/register`, { name, email, password });
  }

  login(email: string, password: string) {
    return this.http
      .post<{ token: string; name: string }>(`${this.api}/login`, { email, password })
      .pipe(tap(res => {
        if (this.isBrowser) {
          localStorage.setItem('token', res.token);
          localStorage.setItem('name', res.name);
        }
        this.userName.set(res.name);
      }));
  }

  // asks the server for the role and updates isAdmin
  refreshRole() {
    if (!this.isBrowser || !this.getToken()) {
      this.isAdmin.set(false);
      return of(false);
    }
    return this.http.get<{ role: string }>(`${this.api}/me`).pipe(
      map(me => me.role === 'admin'),
      catchError(() => of(false)),
      tap(ok => this.isAdmin.set(ok))
    );
  }

  setName(name: string) {
    if (this.isBrowser) localStorage.setItem('name', name);
    this.userName.set(name);
  }

  getToken() { return this.isBrowser ? localStorage.getItem('token') : null; }

  logout() {
    if (this.isBrowser) {
      localStorage.removeItem('token');
      localStorage.removeItem('name');
    }
    this.userName.set(null);
    this.isAdmin.set(false);
  }

  isLoggedIn() { return !!this.getToken(); }
}
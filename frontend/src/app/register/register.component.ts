import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.css']
})
export class RegisterComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  loading = signal(false);
  errorText = signal('');
  emailTaken = signal(false);
  showPassword = signal(false);

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirm: ['', Validators.required]
  });

  invalid(field: 'name' | 'email' | 'password') {
    const c = this.form.controls[field];
    return c.invalid && (c.dirty || c.touched);
  }

  get mismatch(): boolean {
    const v = this.form.getRawValue();
    return !!v.confirm && v.password !== v.confirm;
  }

  togglePassword() {
    this.showPassword.update(v => !v);
  }

  // simple password strength: 0 (empty) to 4
  strength(): { score: number; label: string; color: string } {
    const p = this.form.controls.password.value;
    if (!p) return { score: 0, label: '', color: 'bg-gray-200' };
    if (p.length < 8) return { score: 1, label: 'Too short', color: 'bg-red-400' };

    let score = 1;
    if (p.length >= 12) score++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
    if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) score++;

    const levels = [
      { label: '', color: 'bg-gray-200' },
      { label: 'Weak', color: 'bg-red-400' },
      { label: 'Okay', color: 'bg-amber-400' },
      { label: 'Good', color: 'bg-lime-500' },
      { label: 'Strong', color: 'bg-green-500' }
    ];
    return { score, ...levels[score] };
  }

  submit() {
    if (this.form.invalid || this.mismatch) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorText.set('');
    this.emailTaken.set(false);

    const { name, email, password } = this.form.getRawValue();

    this.auth.register(name, email, password).subscribe({
      next: () => {
        // account created: log in right away
        this.auth.login(email, password).subscribe({
          next: () => {
            this.loading.set(false);
            this.router.navigateByUrl('/');
          },
          error: () => {
            this.loading.set(false);
            this.router.navigateByUrl('/login');
          }
        });
      },
      error: err => {
        this.loading.set(false);
        if (err.status === 409) {
          this.emailTaken.set(true);
          this.errorText.set('This email is already registered.');
        } else {
          this.errorText.set(
            err.status === 0 ? 'Cannot reach the server. Is it running?'
            : err.error?.message || 'Something went wrong. Please try again.'
          );
        }
      }
    });
  }
}
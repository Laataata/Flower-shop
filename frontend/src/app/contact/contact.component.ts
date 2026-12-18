import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './contact.component.html',
  styleUrls: ['./contact.component.css']
})
export class ContactComponent {
  private fb = inject(FormBuilder);
  private http = inject(HttpClient);

  // placeholder shop details: change them here, the page updates itself
  shop = {
    address: ['Musterstraße 1', '12345 Musterstadt'],
    email: 'hello@florenza.com',
    phone: '+49 000 0000000',
    phoneLink: '+490000000000',
    hours: ['Mon–Fri 9:00–18:00', 'Sat 9:00–14:00']
  };

  loading = signal(false);
  sent = signal(false);
  errorText = signal('');

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    subject: [''],
    message: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(3000)]],
    website: [''] // hidden trap field for bots: real people leave it empty
  });

  invalid(field: 'name' | 'email' | 'message') {
    const c = this.form.controls[field];
    return c.invalid && (c.dirty || c.touched);
  }

  messageLength() {
    return this.form.controls.message.value.length;
  }

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.sent.set(false);
    this.errorText.set('');

    this.http.post('http://localhost:3000/api/contact', this.form.getRawValue()).subscribe({
      next: () => {
        this.sent.set(true);
        this.loading.set(false);
        this.form.reset();
      },
      error: err => {
        this.loading.set(false);
        this.errorText.set(
          err.status === 429
            ? 'Too many messages. Please try again later.'
            : err.error?.message || 'Something went wrong. Please try again.'
        );
      }
    });
  }
}
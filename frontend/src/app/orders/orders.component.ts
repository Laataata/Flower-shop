import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CartService, CartItem, OrderResult } from '../cart.service'; // adjust path

export interface NoteDesign {
  id: string;
  label: string;
  bg: string;
  border: string;
  font: string;
}

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './orders.component.html'
})
export class OrdersComponent implements OnInit {
  cart = inject(CartService);

  ngOnInit() {
    this.cart.load();
    this.cart.loadOrders();
  }

  // ---------- Quantity ----------
  setQty(item: CartItem, value: number | string) {
    let qty = Math.floor(Number(value));
    if (!qty || qty < 1) qty = 1;
    if (qty > item.stock_quantity) qty = item.stock_quantity;
    if (qty === item.quantity) {
      this.cart.load();
      return;
    }
    this.cart.update(item.product_id, qty).subscribe();
  }

  changeQty(item: CartItem, delta: number) {
    this.setQty(item, item.quantity + delta);
  }

  remove(productId: number) {
    this.cart.remove(productId).subscribe();
  }

  // ---------- Note ----------
  designs: NoteDesign[] = [
    { id: 'classic',  label: 'Classic',  bg: '#fffdf7', border: '2px solid #d6c9a8', font: "Georgia, serif" },
    { id: 'romantic', label: 'Romantic', bg: '#fff0f3', border: '2px dashed #f4a6b7', font: "'Brush Script MT', cursive" },
    { id: 'elegant',  label: 'Elegant',  bg: '#ffffff', border: '3px double #b8962e', font: "'Times New Roman', serif" },
    { id: 'spring',   label: 'Spring',   bg: '#f1fbef', border: '2px solid #9ad18b', font: "'Comic Sans MS', cursive" },
    { id: 'modern',   label: 'Modern',   bg: '#f3f4f6', border: '1px solid #9ca3af', font: "system-ui, sans-serif" }
  ];

  colors: string[] = [
    '#1f2937', '#b91c1c', '#be185d', '#7e22ce',
    '#1d4ed8', '#047857', '#b45309', '#000000'
  ];

  maxLength = 300;

  noteOpen = false;
  noteItem: CartItem | null = null;
  noteText = '';
  noteColor = this.colors[0];
  noteDesign = 'classic';
  saving = false;
  errorMsg = '';

  openNote(item: CartItem) {
    this.noteItem = item;
    this.noteText = item.note_text ?? '';
    this.noteColor = item.note_color ?? this.colors[0];
    this.noteDesign = item.note_design ?? 'classic';
    this.errorMsg = '';
    this.noteOpen = true;
  }

  closeNote() {
    this.noteOpen = false;
    this.noteItem = null;
  }

  designOf(id: string | null): NoteDesign {
    return this.designs.find(d => d.id === id) ?? this.designs[0];
  }

  saveNote() {
    if (!this.noteItem) return;
    this.saving = true;
    this.errorMsg = '';

    this.cart
      .saveNote(this.noteItem.product_id, this.noteText, this.noteColor, this.noteDesign)
      .subscribe({
        next: () => {
          this.saving = false;
          this.closeNote();
        },
        error: err => {
          this.saving = false;
          if (err.status === 401) {
            this.errorMsg = 'Please log in again.';
          } else if (err.status === 404) {
            this.errorMsg = 'Route not found: restart node server.js.';
          } else if (err.status === 500) {
            this.errorMsg = 'Server error: did you run the ALTER TABLE SQL?';
          } else {
            this.errorMsg = 'Could not save the note.';
          }
          console.error(err);
        }
      });
  }

  deleteNote() {
    this.noteText = '';
    this.saveNote();
  }

  // ---------- Checkout ----------
  checkoutOpen = false;
  placing = false;
  checkoutError = '';
  orderDone: OrderResult | null = null;

  minDate = new Date().toISOString().split('T')[0];

  form = {
    street: '',
    city: '',
    postal_code: '',
    country: 'Germany',
    delivery_date: '',
    payment_method: 'cash_on_delivery'
  };

  openCheckout() {
    this.checkoutError = '';
    this.checkoutOpen = true;
  }

  closeCheckout() {
    this.checkoutOpen = false;
  }

  get formValid(): boolean {
    const f = this.form;
    return !!(f.street.trim() && f.city.trim() && f.postal_code.trim() && f.country.trim());
  }

  placeOrder() {
    if (!this.formValid || this.placing) return;
    this.placing = true;
    this.checkoutError = '';

    this.cart.checkout(this.form).subscribe({
      next: result => {
        this.placing = false;
        this.checkoutOpen = false;
        this.orderDone = result;
      },
      error: err => {
        this.placing = false;
        this.checkoutError =
          err.error?.message ||
          (err.status === 401 ? 'Please log in again.' : 'Could not place the order.');
        console.error(err);
        this.cart.load();
      }
    });
  }

  // ---------- My orders ----------
  statusClass(status: string): string {
    switch (status) {
      case 'confirmed':  return 'bg-blue-100 text-blue-700';
      case 'processing': return 'bg-purple-100 text-purple-700';
      case 'shipped':    return 'bg-orange-100 text-orange-700';
      case 'delivered':  return 'bg-green-100 text-green-700';
      case 'cancelled':  return 'bg-red-100 text-red-700';
      default:           return 'bg-yellow-100 text-yellow-700'; // pending
    }
  }

  paymentLabel(method: string | null): string {
    if (method === 'cash_on_delivery') return 'Pay on delivery';
    if (method === 'bank_transfer') return 'Bank transfer';
    return method ?? '-';
  }
}
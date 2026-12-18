import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';

export interface CartItem {
  id: number;
  product_id: number;
  quantity: number;
  name: string;
  price: number | string;
  stock_quantity: number;
  image_url: string | null;
  note_text: string | null;
  note_color: string | null;
  note_design: string | null;
}

export interface CheckoutData {
  street: string;
  city: string;
  postal_code: string;
  country: string;
  delivery_date: string;
  payment_method: string;
}

export interface OrderResult {
  message: string;
  orderNumber: string;
  total: number;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number | null;
  product_name: string;
  quantity: number;
  unit_price: number | string;
  note_text: string | null;
  note_color: string | null;
  note_design: string | null;
  image_url: string | null;
}

export interface Order {
  id: number;
  order_number: string;
  status: string;
  total_amount: number | string;
  shipping_street: string;
  shipping_city: string;
  shipping_postal_code: string;
  shipping_country: string;
  delivery_date: string | null;
  created_at: string;
  payment_method: string | null;
  payment_status: string | null;
  items: OrderItem[];
}

@Injectable({ providedIn: 'root' })
export class CartService {
  private http = inject(HttpClient);
  private api = 'http://localhost:3000/api/cart';
  private ordersApi = 'http://localhost:3000/api/orders';

  items = signal<CartItem[]>([]);
  count = computed(() => this.items().reduce((s, i) => s + i.quantity, 0));
  total = computed(() =>
    this.items().reduce((s, i) => s + i.quantity * Number(i.price), 0)
  );

  orders = signal<Order[]>([]);

  // ---------- Cart ----------
  load() {
    this.http.get<CartItem[]>(this.api).subscribe({
      next: items => this.items.set(items),
      error: () => this.items.set([])
    });
    
  }
    clear() {
    this.items.set([]);
    this.orders.set([]);
  }

  add(productId: number, quantity = 1) {
    return this.http
      .post(`${this.api}/items`, { productId, quantity })
      .pipe(tap(() => this.load()));
  }

  update(productId: number, quantity: number) {
    return this.http
      .put(`${this.api}/items/${productId}`, { quantity })
      .pipe(tap(() => this.load()));
  }

  saveNote(productId: number, text: string, color: string, design: string) {
    return this.http
      .put(`${this.api}/items/${productId}/note`, { text, color, design })
      .pipe(tap(() => this.load()));
  }

  remove(productId: number) {
    return this.http
      .delete(`${this.api}/items/${productId}`)
      .pipe(tap(() => this.load()));
  }

  // ---------- Orders ----------
  checkout(data: CheckoutData) {
    return this.http
      .post<OrderResult>(this.ordersApi, data)
      .pipe(
        tap(() => {
          this.items.set([]);
          this.loadOrders(); // show the new order in the list
        })
      );
  }

  loadOrders() {
    this.http.get<Order[]>(this.ordersApi).subscribe({
      next: orders => this.orders.set(orders),
      error: () => this.orders.set([])
    });
  }
}
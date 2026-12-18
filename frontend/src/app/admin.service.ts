import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private http = inject(HttpClient);
  private api = 'http://localhost:3000/api/admin';

  check() {
    return this.http.get<{ ok: boolean }>(`${this.api}/check`);
  }

  createCategory(body: { name: string; description: string; parent_id: number | null }) {
    return this.http.post<{ message: string; slug: string }>(`${this.api}/categories`, body);
  }

  updateCategory(id: number, name: string, description: string) {
    return this.http.put(`${this.api}/categories/${id}`, { name, description });
  }

  deleteCategory(id: number) {
    return this.http.delete(`${this.api}/categories/${id}`);
  }

  seedCategories() {
    return this.http.post(`${this.api}/categories/seed`, {});
  }

  getProductCategories(productId: number) {
    return this.http.get<number[]>(`${this.api}/products/${productId}/categories`);
  }

  setProductCategories(productId: number, categoryIds: number[]) {
    return this.http.put(`${this.api}/products/${productId}/categories`, { categoryIds });
  }
}
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  parent_id: number | null;
  children?: Category[];
}

export interface CategoryPage {
  category: Category;
  parent: { name: string; slug: string } | null;
  related: { name: string; slug: string }[];
  products: any[];
}

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private http = inject(HttpClient);
  private api = 'http://localhost:3000/api/categories';

  getTree() {
    return this.http.get<Category[]>(this.api);
  }

  getBySlug(slug: string) {
    return this.http.get<CategoryPage>(`${this.api}/${slug}`);
  }

  getAllProducts() {
    return this.http.get<any[]>(`${this.api}/all/products`);
  }
}
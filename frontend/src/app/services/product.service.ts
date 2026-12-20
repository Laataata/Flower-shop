
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class ProductService {

  private apiUrl = 'http://localhost:3000/api/products';

  constructor(private http: HttpClient) {}

  getProducts() {
    return this.http.get<any[]>(this.apiUrl);
  }

addProduct(formData: FormData) {
  return this.http.post(
    'http://localhost:3000/api/products',
    formData
  );
}
// Add these two methods inside ProductService (services/product.service.ts).
// Send the token exactly the same way addProduct() does
// (if it adds an Authorization header by hand, add the same header here).
// Replace the base URL if your service uses a different variable.

updateProduct(id: number, formData: FormData) {
  return this.http.put(`http://localhost:3000/api/admin/products/${id}`, formData);
}

deleteProduct(id: number) {
  return this.http.delete(`http://localhost:3000/api/admin/products/${id}`);
}

}

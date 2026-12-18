import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ProductService } from '../services/product.service';
import { CartService } from '../cart.service';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css']
})
export class HomeComponent implements OnInit {

  products: any[] = [];

  cart = inject(CartService);
  private router = inject(Router);

  constructor(private productService: ProductService) {}

  ngOnInit() {
    this.productService.getProducts().subscribe(data => {
      this.products = data;
    });
  }

  // ---------- Falling petals (fixed values, same on server and browser) ----------
  petals = Array.from({ length: 14 }, (_, i) => ({
    left: (i * 37 + 11) % 100,
    delay: (i * 1.3) % 9,
    duration: 9 + ((i * 7) % 8),
    size: 14 + ((i * 5) % 16)
  }));

  // ---------- Pagination (featured section) ----------
  currentPage = 1;
  itemsPerPage = 1;

  get paginatedProducts() {
    const start = (this.currentPage - 1) * this.itemsPerPage;
    return this.products.slice(start, start + this.itemsPerPage);
  }

  get totalPages() {
    return Math.ceil(this.products.length / this.itemsPerPage);
  }

  nextPage() {
    if (this.currentPage < this.totalPages) this.currentPage++;
  }

  previousPage() {
    if (this.currentPage > 1) this.currentPage--;
  }

  get pages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages) this.currentPage = page;
  }

  // ---------- Search (catalog) ----------
  search = '';

  get filtered() {
    const q = this.search.trim().toLowerCase();
    if (!q) return this.products;
    return this.products.filter(p =>
      `${p.name} ${p.description ?? ''}`.toLowerCase().includes(q)
    );
  }

  // ---------- Quantity ----------
  quantities: Record<number, number> = {};

  unavailable(product: any): boolean {
    return product.is_active != 1 || product.stock_quantity < 1;
  }

  getQty(product: any): number {
    return this.quantities[product.id] ?? 1;
  }

  setQty(product: any, value: number | string) {
    const max = product.stock_quantity > 0 ? product.stock_quantity : 1;
    let qty = Math.floor(Number(value));
    if (!qty || qty < 1) qty = 1;
    if (qty > max) qty = max;
    this.quantities[product.id] = qty;
  }

  changeQty(product: any, delta: number) {
    this.setQty(product, this.getQty(product) + delta);
  }

  // ---------- Cart ----------
  justAdded: number | null = null;

  addToCart(product: any) {
    this.cart.add(product.id, this.getQty(product)).subscribe({
      next: () => {
        this.quantities[product.id] = 1;
        this.justAdded = product.id;
        setTimeout(() => {
          if (this.justAdded === product.id) this.justAdded = null;
        }, 1800);
      },
      error: err => {
        if (err.status === 401) {
          this.router.navigate(['/login']);
        } else {
          console.error(err);
        }
      }
    });
  }

  // ---------- Smooth scroll ----------
  scrollTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
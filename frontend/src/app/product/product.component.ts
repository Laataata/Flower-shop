import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductService } from '../services/product.service';

@Component({
  selector: 'app-product',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './product.component.html',
  styleUrls: ['./product.component.css']
})
export class ProductComponent implements OnInit {
  private productService = inject(ProductService);

  // ---------- list ----------
  products = signal<any[]>([]);
  loadingList = signal(true);
  search = signal('');

  filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return this.products();
    return this.products().filter(p =>
      `${p.name} ${p.description ?? ''}`.toLowerCase().includes(q)
    );
  });

  // ---------- form ----------
  editingId = signal<number | null>(null);
  name = '';
  description = '';
  price = 0;
  stock_quantity = 1;
  is_active = 1;
  selectedImage: File | null = null;
  preview = signal<string | null>(null);
  loading = signal(false);

  // ---------- ui ----------
  confirmId = signal<number | null>(null);
  message = signal<{ text: string; error: boolean } | null>(null);
  private messageTimer: any = null;

  ngOnInit() {
    this.load();
  }

  load() {
    this.productService.getProducts().subscribe({
      next: data => {
        this.products.set(data);
        this.loadingList.set(false);
      },
      error: () => this.loadingList.set(false)
    });
  }

  imageUrl(p: any): string {
    return 'http://localhost:3000/uploads/' + p.image_url;
  }

  // ---------- image ----------
  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.selectedImage = file;
    this.preview.set(URL.createObjectURL(file));
  }

  // ---------- add / edit ----------
  startEdit(p: any) {
    this.editingId.set(p.id);
    this.name = p.name;
    this.description = p.description ?? '';
    this.price = Number(p.price);
    this.stock_quantity = p.stock_quantity;
    this.is_active = p.is_active == 1 ? 1 : 0;
    this.selectedImage = null;
    this.preview.set(p.image_url ? this.imageUrl(p) : null);
    this.confirmId.set(null);
    document.getElementById('product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  cancelEdit() {
    this.resetForm();
  }

  private resetForm() {
    this.editingId.set(null);
    this.name = '';
    this.description = '';
    this.price = 0;
    this.stock_quantity = 1;
    this.is_active = 1;
    this.selectedImage = null;
    this.preview.set(null);
  }

  save() {
    if (this.loading()) return;

    if (!this.name.trim() || this.price < 0 || this.stock_quantity < 0) {
      this.show('Please fill in the name, a valid price and stock.', true);
      return;
    }

    const formData = new FormData();
    formData.append('name', this.name.trim());
    formData.append('description', this.description);
    formData.append('price', String(this.price));
    formData.append('stock_quantity', String(this.stock_quantity));
    formData.append('is_active', String(this.is_active));
    if (this.selectedImage) formData.append('image', this.selectedImage);

    const id = this.editingId();
    const request = id === null
      ? this.productService.addProduct(formData)
      : this.productService.updateProduct(id, formData);

    this.loading.set(true);
    request.subscribe({
      next: () => {
        this.show(id === null ? 'Product added ✓' : 'Product updated ✓', false);
        this.resetForm();
        this.loading.set(false);
        this.load();
      },
      error: err => {
        console.error(err);
        this.show(this.errorText(err), true);
        this.loading.set(false);
      }
    });
  }

  // ---------- delete (two steps, no popup) ----------
  askDelete(p: any) {
    this.confirmId.set(p.id);
  }

  cancelDelete() {
    this.confirmId.set(null);
  }

  confirmDelete(p: any) {
    this.productService.deleteProduct(p.id).subscribe({
      next: () => {
        if (this.editingId() === p.id) this.resetForm();
        this.confirmId.set(null);
        this.show('Product deleted', false);
        this.load();
      },
      error: err => {
        console.error(err);
        this.confirmId.set(null);
        this.show(this.errorText(err), true);
      }
    });
  }

  // ---------- helpers ----------
  unavailable(p: any): boolean {
    return p.is_active != 1;
  }

  private errorText(err: any): string {
    if (err.status === 401 || err.status === 403) return 'Admins only: please log in as admin.';
    return err.error?.message || 'Something went wrong';
  }

  private show(text: string, error: boolean) {
    this.message.set({ text, error });
    clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => this.message.set(null), 3200);
  }
}
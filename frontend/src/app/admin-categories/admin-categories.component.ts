import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminService } from '../admin.service';
import { CategoryService, Category } from '../category.service';
import { ProductService } from '../services/product.service';

@Component({
  selector: 'app-admin-categories',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-categories.component.html',
  styleUrls: ['./admin-categories.component.css']
})
export class AdminCategoriesComponent implements OnInit {
  private admin = inject(AdminService);
  private categoriesApi = inject(CategoryService);
  private productService = inject(ProductService);
  private router = inject(Router);

  loading = signal(true);
  forbidden = signal(false);
  tab = signal<'categories' | 'products'>('categories');

  tree = signal<Category[]>([]);
  products = signal<any[]>([]);

  ngOnInit() {
    this.admin.check().subscribe({
      next: () => {
        this.loading.set(false);
        this.loadTree();
        this.productService.getProducts().subscribe(p => this.products.set(p));
      },
      error: err => {
        this.loading.set(false);
        if (err.status === 401) this.router.navigate(['/login']);
        else this.forbidden.set(true);
      }
    });
  }

  loadTree() {
    this.categoriesApi.getTree().subscribe({
      next: t => this.tree.set(t),
      error: () => this.tree.set([])
    });
  }

  // ---------- Toast ----------
  toast = signal<{ text: string; ok: boolean } | null>(null);

  private show(text: string, ok = true) {
    this.toast.set({ text, ok });
    setTimeout(() => this.toast.set(null), 3000);
  }

  private errText(err: any, fallback: string): string {
    return err?.error?.message || fallback;
  }

  // ---------- Add ----------
  newName = '';
  newDescription = '';
  newParent: number | null = null;
  adding = false;

  addCategory() {
    if (this.newName.trim().length < 2 || this.adding) return;
    this.adding = true;

    this.admin.createCategory({
      name: this.newName,
      description: this.newDescription,
      parent_id: this.newParent
    }).subscribe({
      next: () => {
        this.adding = false;
        this.newName = '';
        this.newDescription = '';
        this.loadTree();
        this.show('Category added ✓');
      },
      error: err => {
        this.adding = false;
        this.show(this.errText(err, 'Could not add the category'), false);
      }
    });
  }

  seeding = false;

  seedDefaults() {
    if (this.seeding) return;
    this.seeding = true;
    this.admin.seedCategories().subscribe({
      next: () => {
        this.seeding = false;
        this.loadTree();
        this.show('Default categories added ✓');
      },
      error: err => {
        this.seeding = false;
        this.show(this.errText(err, 'Could not add the default categories'), false);
      }
    });
  }

  // ---------- Edit ----------
  editingId = signal<number | null>(null);
  editName = '';
  editDescription = '';

  startEdit(c: Category) {
    this.editingId.set(c.id);
    this.editName = c.name;
    this.editDescription = c.description ?? '';
  }

  cancelEdit() {
    this.editingId.set(null);
  }

  saveEdit(c: Category) {
    if (this.editName.trim().length < 2) return;
    this.admin.updateCategory(c.id, this.editName, this.editDescription).subscribe({
      next: () => {
        this.editingId.set(null);
        this.loadTree();
        this.show('Category updated ✓');
      },
      error: err => this.show(this.errText(err, 'Could not update'), false)
    });
  }

  // ---------- Delete ----------
  remove(c: Category) {
    const hasKids = (c.children ?? []).length > 0;
    const msg = hasKids
      ? `Delete "${c.name}" and its ${c.children!.length} items?`
      : `Delete "${c.name}"?`;

    if (!window.confirm(msg)) return;

    this.admin.deleteCategory(c.id).subscribe({
      next: () => {
        this.loadTree();
        this.show('Category deleted');
      },
      error: err => this.show(this.errText(err, 'Could not delete'), false)
    });
  }

  // ---------- Products tab ----------
  selectedProduct = signal<any | null>(null);
  selectedCats = signal<number[]>([]);
  savingProduct = false;

  selectProduct(p: any) {
    this.selectedProduct.set(p);
    this.selectedCats.set([]);
    this.admin.getProductCategories(p.id).subscribe({
      next: ids => this.selectedCats.set(ids),
      error: err => this.show(this.errText(err, 'Could not load categories'), false)
    });
  }

  isChecked(id: number): boolean {
    return this.selectedCats().includes(id);
  }

  toggleCat(id: number) {
    this.selectedCats.update(list =>
      list.includes(id) ? list.filter(x => x !== id) : [...list, id]
    );
  }

  saveProductCategories() {
    const p = this.selectedProduct();
    if (!p || this.savingProduct) return;
    this.savingProduct = true;

    this.admin.setProductCategories(p.id, this.selectedCats()).subscribe({
      next: () => {
        this.savingProduct = false;
        this.show('Categories saved ✓');
      },
      error: err => {
        this.savingProduct = false;
        this.show(this.errText(err, 'Could not save'), false);
      }
    });
  }

  imageUrl(p: any): string {
    return 'http://localhost:3000/uploads/' + p.image_url;
  }
}
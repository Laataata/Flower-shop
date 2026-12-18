import { Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CategoryService, Category } from '../category.service';
import { CartService } from '../cart.service';

@Component({
  selector: 'app-category',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './category.component.html',
  styleUrls: ['./category.component.css']
})
export class CategoryComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private categories = inject(CategoryService);
  private cart = inject(CartService);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  // all occasions (left list)
  tree = signal<Category[]>([]);

  // current selection (null = all bouquets)
  slug = signal<string | null>(null);
  title = signal('All bouquets');
  description = signal<string | null>(null);
  parent = signal<{ name: string; slug: string } | null>(null);
  rawProducts = signal<any[]>([]);

  loading = signal(true);
  notFound = signal(false);
  filtersOpen = signal(false);
  justAdded = signal<number | null>(null);

  // sorting
  sortBy = signal<'new' | 'low' | 'high'>('new');

  products = computed(() => {
    const list = [...this.rawProducts()];
    switch (this.sortBy()) {
      case 'low':  return list.sort((a, b) => Number(a.price) - Number(b.price));
      case 'high': return list.sort((a, b) => Number(b.price) - Number(a.price));
      default:     return list; // newest first (server order)
    }
  });

  ngOnInit() {
    this.categories.getTree().subscribe({
      next: t => this.tree.set(t),
      error: () => this.tree.set([])
    });

    // runs again whenever the URL changes (another occasion clicked)
    this.route.paramMap.subscribe(params => {
      const slug = params.get('slug');
      this.slug.set(slug);
      this.filtersOpen.set(false);
      this.load(slug);

      if (this.isBrowser) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  private load(slug: string | null) {
    this.loading.set(true);
    this.notFound.set(false);

    if (!slug) {
      this.categories.getAllProducts().subscribe({
        next: products => {
          this.title.set('All bouquets');
          this.description.set('Choose an occasion on the list, or browse everything.');
          this.parent.set(null);
          this.rawProducts.set(products);
          this.loading.set(false);
        },
        error: () => {
          this.rawProducts.set([]);
          this.loading.set(false);
        }
      });
      return;
    }

    this.categories.getBySlug(slug).subscribe({
      next: data => {
        this.title.set(data.category.name);
        this.description.set(data.category.description);
        this.parent.set(data.parent);
        this.rawProducts.set(data.products);
        this.loading.set(false);
      },
      error: () => {
        this.rawProducts.set([]);
        this.notFound.set(true);
        this.loading.set(false);
      }
    });
  }

  // a group is open when it, or one of its items, is selected
  isOpenGroup(g: Category): boolean {
    const s = this.slug();
    return g.slug === s || (g.children ?? []).some(c => c.slug === s);
  }

  setSort(value: string) {
    if (value === 'low' || value === 'high' || value === 'new') {
      this.sortBy.set(value);
    }
  }

  unavailable(p: any): boolean {
    return p.is_active != 1 || p.stock_quantity < 1;
  }

  imageUrl(p: any): string {
    return 'http://localhost:3000/uploads/' + p.image_url;
  }

  addToCart(p: any) {
    if (this.unavailable(p)) return;
    this.cart.add(p.id, 1).subscribe({
      next: () => {
        this.justAdded.set(p.id);
        setTimeout(() => {
          if (this.justAdded() === p.id) this.justAdded.set(null);
        }, 1800);
      },
      error: err => {
        if (err.status === 401) this.router.navigate(['/login']);
        else console.error(err);
      }
    });
  }
}
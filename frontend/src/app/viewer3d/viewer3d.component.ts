import {
  Component, OnInit, OnDestroy, HostListener,
  inject, signal, computed, PLATFORM_ID
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ProductService } from '../services/product.service';
import { CartService } from '../cart.service';

@Component({
  selector: 'app-viewer3d',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './viewer3d.component.html',
  styleUrls: ['./viewer3d.component.css']
})
export class Viewer3dComponent implements OnInit, OnDestroy {

  private productService = inject(ProductService);
  private cart = inject(CartService);
  private router = inject(Router);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  // ---------- Data ----------
  products = signal<any[]>([]);
  loadingProducts = signal(true);
  currentIndex = signal(0);
  totalPages = computed(() => this.products().length);
  current = computed(() => this.products()[this.currentIndex()] ?? null);

  // ---------- Auto-rotate ----------
  autoplay = signal(true);
  hovering = signal(false);
  private timer: any = null;
  private lastAction = Date.now();

  ngOnInit() {
    this.productService.getProducts().subscribe({
      next: data => {
        this.products.set(data);
        this.loadingProducts.set(false);
      },
      error: () => this.loadingProducts.set(false)
    });

    if (this.isBrowser) {
      this.timer = setInterval(() => {
        if (!this.autoplay() || this.hovering() || this.totalPages() < 2) return;
        if (Date.now() - this.lastAction > 5500) {
          this.step(1, false);
        }
      }, 1000);
    }
  }

  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  toggleAuto() {
    this.autoplay.update(v => !v);
    this.lastAction = Date.now();
  }

  // ---------- Navigation ----------
  private step(dir: 1 | -1, manual = true) {
    const n = this.totalPages();
    if (n < 2) return;
    this.currentIndex.update(i => (i + dir + n) % n); // loops around
    this.lastAction = manual ? Date.now() : Date.now() - 1500;
  }

  nextPage()     { this.step(1); }
  previousPage() { this.step(-1); }

  goTo(i: number) {
    if (i === this.currentIndex()) return;
    this.currentIndex.set(i);
    this.lastAction = Date.now();
  }

  pad(n: number): string {
    return n < 10 ? '0' + n : String(n);
  }

  // ---------- 3D helpers (used by the template) ----------
  // shortest distance around the loop
  private offset(i: number): number {
    const n = this.totalPages();
    let o = i - this.currentIndex();
    if (o > n / 2) o -= n;
    if (o < -n / 2) o += n;
    return o;
  }

  isNear(i: number): boolean {
    return Math.abs(this.offset(i)) <= 2;
  }

  slideTransform(i: number): string {
    const o = this.offset(i);
    const a = Math.abs(o);
    return (
      `translateX(${-50 + o * 64}%) ` +
      `translateZ(${-a * 230}px) ` +
      `rotateY(${-o * 36}deg) ` +
      `scale(${Math.max(0.6, 1 - a * 0.08)})`
    );
  }

  slideOpacity(i: number): number {
    const a = Math.abs(this.offset(i));
    if (a === 0) return 1;
    if (a === 1) return 0.9;
    if (a === 2) return 0.4;
    return 0;
  }

  slideZ(i: number): number {
    return 10 - Math.abs(Math.round(this.offset(i)));
  }

  imageUrl(p: any): string {
    return 'http://localhost:3000/uploads/' + p.image_url;
  }

  // ---------- Mouse tilt (3D parallax) ----------
  tiltX = signal(0);
  tiltY = signal(0);

  tiltTransform = computed(
    () => `rotateX(${this.tiltX()}deg) rotateY(${this.tiltY()}deg)`
  );

  onPointerMove(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    this.tiltY.set(+(x * 10).toFixed(2));
    this.tiltX.set(+(-y * 6).toFixed(2));
  }

  onPointerLeave() {
    this.tiltX.set(0);
    this.tiltY.set(0);
    this.hovering.set(false);
  }

  // ---------- Mouse drag ----------
  private downX = 0;
  private dragging = false;

  onDown(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    this.dragging = true;
    this.downX = e.clientX;
  }

  onUp(e: PointerEvent) {
    if (!this.dragging) return;
    this.dragging = false;
    const dx = e.clientX - this.downX;
    if (Math.abs(dx) < 50) return;
    dx < 0 ? this.nextPage() : this.previousPage();
  }

  // ---------- Touch swipe ----------
  private startX = 0;
  private startY = 0;

  onTouchStart(e: TouchEvent) {
    this.startX = e.changedTouches[0].clientX;
    this.startY = e.changedTouches[0].clientY;
  }

  onTouchEnd(e: TouchEvent) {
    const dx = e.changedTouches[0].clientX - this.startX;
    const dy = e.changedTouches[0].clientY - this.startY;
    // only horizontal swipes, so the page can still scroll up and down
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
    dx < 0 ? this.nextPage() : this.previousPage();
  }

  // ---------- Keyboard ----------
  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'ArrowRight') this.nextPage();
    if (e.key === 'ArrowLeft') this.previousPage();
  }

  // ---------- Quantity ----------
  quantities: Record<number, number> = {};

  getQty(p: any): number {
    return this.quantities[p.id] ?? 1;
  }

  setQty(p: any, value: number | string) {
    const max = p.stock_quantity > 0 ? p.stock_quantity : 1;
    let qty = Math.floor(Number(value));
    if (!qty || qty < 1) qty = 1;
    if (qty > max) qty = max;
    this.quantities[p.id] = qty;
  }

  changeQty(p: any, delta: number) {
    this.setQty(p, this.getQty(p) + delta);
  }

  // ---------- Cart ----------
  justAdded = signal<number | null>(null);

  unavailable(p: any): boolean {
    return p.is_active != 1 || p.stock_quantity < 1;
  }

  addToCart(p: any) {
    if (this.unavailable(p)) return;
    this.cart.add(p.id, this.getQty(p)).subscribe({
      next: () => {
        this.quantities[p.id] = 1;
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
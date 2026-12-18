import { Component, OnDestroy, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './about.component.html',
  styleUrls: ['./about.component.css']
})
export class AboutComponent implements OnInit, OnDestroy {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private frame = 0;

  values = [
    { icon: '🌸', title: 'Always fresh', text: 'Flowers are sourced from trusted growers and delivered at their best.' },
    { icon: '💐', title: 'Made by hand', text: 'Every bouquet is arranged by a florist, never off an assembly line.' },
    { icon: '🚚', title: 'Careful delivery', text: 'Packaged to arrive in perfect shape, on the date you choose.' }
  ];

  // placeholder numbers: change them to the real ones
  stats = [
    { target: 5,   suffix: 'k+', label: 'Happy customers' },
    { target: 40,  suffix: '+',  label: 'Bouquets' },
    { target: 100, suffix: '%',  label: 'Fresh guarantee' }
  ];

  counts = signal<number[]>(this.stats.map(() => 0));

  ngOnInit() {
    if (!this.isBrowser) {
      // on the server show the final numbers
      this.counts.set(this.stats.map(s => s.target));
      return;
    }

    // numbers count up once
    const start = performance.now();
    const duration = 1600;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.counts.set(this.stats.map(s => Math.round(s.target * eased)));
      if (t < 1) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  ngOnDestroy() {
    if (this.isBrowser && this.frame) cancelAnimationFrame(this.frame);
  }
}
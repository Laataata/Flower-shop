import { Component, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CategoryService, Category } from '../category.service';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './footer.component.html',
  styleUrls: ['./footer.component.css']
})
export class FooterComponent implements OnInit {
  private categoryService = inject(CategoryService);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  year = new Date().getFullYear();
  groups = signal<Category[]>([]);

  // placeholder shop details: use the same values as the Contact page
  shop = {
    address: ['Musterstraße 1', '12345 Musterstadt'],
    email: 'hello@california.com',
    phone: '+49 000 0000000',
    phoneLink: '+490000000000',
    hours: 'Mon–Fri 9:00–18:00 · Sat 9:00–14:00'
  };

  // replace the "#" with your real profile links
  social = {
    instagram: '#',
    facebook: '#'
  };

  ngOnInit() {
    this.categoryService.getTree().subscribe({
      next: tree => this.groups.set(tree),
      error: () => this.groups.set([])
    });
  }

  toTop() {
    if (this.isBrowser) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
}
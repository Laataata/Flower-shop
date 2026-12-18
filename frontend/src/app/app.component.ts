import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink } from '@angular/router';
import { CartService } from './cart.service'; // adjust path
import { NavbarComponent } from './navbar/navbar.component';
import { FooterComponent } from './footer/footer.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, NavbarComponent, FooterComponent], // keep what you already have, add CommonModule
  templateUrl: './app.component.html'
})
export class AppComponent implements OnInit {
  cart = inject(CartService);

  ngOnInit() {
    this.cart.load();
  }
}

import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ProductService } from '../services/product.service';

@Component({
  selector: 'app-product',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './product.component.html'
})
export class ProductComponent {

  name: string = '';
  description: string = '';
  price: number = 0;
  is_active: number = 1;
  stock_quantity: number = 1;

  selectedImage: File | null = null;
  loading = false;

  constructor(private productService: ProductService) {}

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;

    if (input.files?.length) {
      this.selectedImage = input.files[0];
    }
  }

  addProduct() {

    if (this.loading) return;

    const formData = new FormData();

    formData.append('name', this.name);
    formData.append('description', this.description);
    formData.append('price', this.price.toString());
    formData.append('stock_quantity', this.stock_quantity.toString());
    formData.append('is_active', this.is_active.toString());

    if (this.selectedImage) {
      formData.append('image', this.selectedImage);
    }

    this.loading = true;

    this.productService.addProduct(formData).subscribe({

      next: (response) => {
        alert('Product added successfully!');

        this.name = '';
        this.description = '';
        this.price = 0;
        this.stock_quantity = 1;
        this.is_active = 1;
        this.selectedImage = null;

        this.loading = false;
      },

      error: (error) => {
        console.error(error);
        alert('Error adding product');
        this.loading = false;
      }

    });
  }
}

# California Flowers (Florenza)

Online flower shop built with Angular, Node.js/Express and MySQL/MariaDB.

## Features
- Bouquet catalog, "Other Occasions" categories and a 3D viewer
- Cart, handwritten note (text, color, card design), checkout, order history
- Login, register, profile with saved addresses
- Admin pages (role `admin`): categories and products
- Order confirmation and contact-form emails (Nodemailer)

## Project structure
```
backend/    Express API (server.js, mail.js)
frontend/   Angular app
database/   schema.sql (structure only, no data)
```

## Setup

### 1. Database
Create an empty database named `flower_shop` (phpMyAdmin or MySQL) and import `database/schema.sql`.

### 2. Backend
```
cd backend
cp .env.example .env      # Windows: copy .env.example .env  -> then fill in your own values
npm install
npm start
```
The API runs on http://localhost:3000.

### 3. Frontend
```
cd frontend
npm install
npm start
```
Open http://localhost:4200

### 4. First admin and first content
1. Register a user on the website.
2. Make it admin:
   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
   ```
3. Log in, open **Admin → Categories** and click "Add default categories".
4. Open **Product** to add bouquets, then assign their categories in the admin page.

## Email
Order and contact emails need the `MAIL_*` values in `backend/.env`.
Test them with `npm run test-mail` inside `backend/`.

## Notes
- This is a demo project: contact details, statistics and texts are placeholders.
- Payment is "pay on delivery" or "bank transfer" only (no online payment).
- Never commit `backend/.env`.

## Screenshots
Add a few images in a `screenshots/` folder and link them here.

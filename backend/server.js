require('./setup-env');
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { sendOrderEmails, sendContactEmail } = require('./mail');

const app = express();

app.use(cors({ origin: 'http://localhost:4200' }));
app.use(express.json());

// =====================================================
// Database
// =====================================================
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT) || 3306,
  connectionLimit: 10
});

// =====================================================
// Uploads
// =====================================================
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}
app.use('/uploads', express.static(uploadDir));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const upload = multer({ storage });

// =====================================================
// Auth middleware
// =====================================================
function auth(req, res, next) {
  const header = req.headers.authorization;
  const token = header && header.split(' ')[1];
  if (!token) {
    return res.status(401).json({ message: 'No token' });
  }
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
}

// only users with role = 'admin' (checked in the database)
async function adminOnly(req, res, next) {
  try {
    const [[u]] = await pool.query('SELECT role FROM users WHERE id = ?', [req.user.id]);
    if (!u || u.role !== 'admin') {
      return res.status(403).json({ message: 'Admins only' });
    }
    next();
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
}

// =====================================================
// Products
// =====================================================
app.post('/api/products', auth, adminOnly, upload.single('image'), async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { name, description, price, stock_quantity, is_active } = req.body;
    const image = req.file ? req.file.filename : null;

    await connection.beginTransaction();

    const [result] = await connection.query(
      `INSERT INTO products (name, description, price, stock_quantity, is_active)
       VALUES (?, ?, ?, ?, ?)`,
      [name, description || '', Number(price), Number(stock_quantity), Number(is_active)]
    );

    const productId = result.insertId;

    if (image) {
      await connection.query(
        `INSERT INTO product_images (product_id, image_url, is_primary)
         VALUES (?, ?, ?)`,
        [productId, image, 1]
      );
    }

    await connection.commit();

    res.status(201).json({
      message: 'Product added successfully',
      productId,
      image
    });
  } catch (error) {
    await connection.rollback();
    console.error(error);
    res.status(500).json({ error: error.message });
  } finally {
    connection.release();
  }
});

app.get('/api/products', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT p.*, pi.image_url
      FROM products p
      LEFT JOIN product_images pi
        ON p.id = pi.product_id AND pi.is_primary = 1
    `);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Database error' });
  }
});

// =====================================================
// Register / Login / Me
// =====================================================
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Missing fields' });
    }

    const [exist] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (exist.length) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    const hash = await bcrypt.hash(password, 10);
    await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      [name, email, hash]
    );

    res.status(201).json({ message: 'User created' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Missing fields' });
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    const user = rows[0];

    if (!user || !user.password_hash) {
      return res.status(401).json({ message: 'Wrong Email or Password' });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ message: 'Wrong Email or Password' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name },
      process.env.JWT_SECRET,
      { expiresIn: '2h' }
    );

    res.json({ token, name: user.name });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/me -> current user with role (read from the database)
app.get('/api/me', auth, async (req, res) => {
  try {
    const [[u]] = await pool.query(
      'SELECT id, name, role FROM users WHERE id = ?', [req.user.id]
    );
    if (!u) return res.status(404).json({ message: 'User not found' });
    res.json(u);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// =====================================================
// Profile
// =====================================================
const profileRouter = express.Router();

// GET /api/profile -> user, stats, addresses
profileRouter.get('/', auth, async (req, res) => {
  try {
    const uid = req.user.id;

    const [[user]] = await pool.query(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ?',
      [uid]
    );
    if (!user) return res.status(404).json({ message: 'User not found' });

    const [[o]] = await pool.query(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount), 0) AS spent
       FROM orders WHERE user_id = ? AND status <> 'cancelled'`,
      [uid]
    );

    const [[i]] = await pool.query(
      `SELECT COALESCE(SUM(oi.quantity), 0) AS items
       FROM order_items oi JOIN orders od ON od.id = oi.order_id
       WHERE od.user_id = ? AND od.status <> 'cancelled'`,
      [uid]
    );

    const [addresses] = await pool.query(
      'SELECT id, street, city, postal_code, country FROM addresses WHERE user_id = ? ORDER BY id DESC',
      [uid]
    );

    res.json({
      user,
      stats: { orders: Number(o.orders), spent: Number(o.spent), items: Number(i.items) },
      addresses
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/profile  { name }
profileRouter.put('/', auth, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 150);
    if (name.length < 2) {
      return res.status(400).json({ message: 'Name must have at least 2 characters' });
    }
    await pool.query('UPDATE users SET name = ? WHERE id = ?', [name, req.user.id]);
    res.json({ message: 'Profile updated', name });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/profile/password  { currentPassword, newPassword }
profileRouter.put('/password', auth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ message: 'New password must have at least 8 characters' });
    }

    const [[user]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const ok = user && await bcrypt.compare(currentPassword, user.password_hash);
    if (!ok) {
      return res.status(401).json({ message: 'Current password is wrong' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    res.json({ message: 'Password changed' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/profile/addresses
profileRouter.post('/addresses', auth, async (req, res) => {
  try {
    const { street, city, postal_code, country } = req.body;
    const fields = [street, city, postal_code, country];
    if (!fields.every(v => v && String(v).trim())) {
      return res.status(400).json({ message: 'Please fill in all address fields' });
    }

    const [[c]] = await pool.query('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?', [req.user.id]);
    if (c.n >= 5) {
      return res.status(400).json({ message: 'You can save up to 5 addresses' });
    }

    await pool.query(
      'INSERT INTO addresses (user_id, street, city, postal_code, country) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, String(street).trim(), String(city).trim(), String(postal_code).trim(), String(country).trim()]
    );
    res.status(201).json({ message: 'Address saved' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/profile/addresses/:id
profileRouter.delete('/addresses/:id', auth, async (req, res) => {
  try {
    await pool.query('DELETE FROM addresses WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ message: 'Address removed' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

app.use('/api/profile', profileRouter);

// =====================================================
// Cart
// =====================================================
const cartRouter = express.Router();

// GET /api/cart -> items with product info and notes
cartRouter.get('/', auth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ci.id, ci.product_id, ci.quantity,
              ci.note_text, ci.note_color, ci.note_design,
              p.name, p.price, p.stock_quantity, pi.image_url
       FROM carts c
       JOIN cart_items ci ON ci.cart_id = c.id
       JOIN products p ON p.id = ci.product_id
       LEFT JOIN product_images pi ON pi.product_id = p.id AND pi.is_primary = 1
       WHERE c.user_id = ?`,
      [req.user.id]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/cart/items  { productId, quantity }
cartRouter.post('/items', auth, async (req, res) => {
  const { productId, quantity = 1 } = req.body;
  const userId = req.user.id;

  try {
    const [[product]] = await pool.query(
      'SELECT id, stock_quantity FROM products WHERE id = ? AND is_active = 1',
      [productId]
    );
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    let [[cart]] = await pool.query('SELECT id FROM carts WHERE user_id = ?', [userId]);
    if (!cart) {
      const [r] = await pool.query('INSERT INTO carts (user_id) VALUES (?)', [userId]);
      cart = { id: r.insertId };
    }

    await pool.query(
      `INSERT INTO cart_items (cart_id, product_id, quantity)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = LEAST(quantity + VALUES(quantity), ?)`,
      [cart.id, productId, quantity, product.stock_quantity]
    );

    res.status(201).json({ message: 'Added to cart' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/cart/items/:productId/note  { text, color, design }
cartRouter.put('/items/:productId/note', auth, async (req, res) => {
  try {
    const allowedDesigns = ['classic', 'romantic', 'elegant', 'spring', 'modern'];
    const colorOk = /^#[0-9a-fA-F]{6}$/;

    const text = String(req.body.text || '').trim().slice(0, 300);
    const color = colorOk.test(req.body.color) ? req.body.color : '#1f2937';
    const design = allowedDesigns.includes(req.body.design) ? req.body.design : 'classic';

    await pool.query(
      `UPDATE cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       SET ci.note_text = ?, ci.note_color = ?, ci.note_design = ?
       WHERE c.user_id = ? AND ci.product_id = ?`,
      [text || null, text ? color : null, text ? design : null, req.user.id, req.params.productId]
    );

    res.json({ message: 'Note saved' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/cart/items/:productId  { quantity }
cartRouter.put('/items/:productId', auth, async (req, res) => {
  try {
    const productId = Number(req.params.productId);
    let quantity = Math.floor(Number(req.body.quantity));

    const [[product]] = await pool.query(
      'SELECT stock_quantity FROM products WHERE id = ? AND is_active = 1',
      [productId]
    );
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    if (!quantity || quantity < 1) quantity = 1;
    if (quantity > product.stock_quantity) quantity = product.stock_quantity;

    await pool.query(
      `UPDATE cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       SET ci.quantity = ?
       WHERE c.user_id = ? AND ci.product_id = ?`,
      [quantity, req.user.id, productId]
    );

    res.json({ message: 'Updated', quantity });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/cart/items/:productId
cartRouter.delete('/items/:productId', auth, async (req, res) => {
  try {
    await pool.query(
      `DELETE ci FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       WHERE c.user_id = ? AND ci.product_id = ?`,
      [req.user.id, req.params.productId]
    );
    res.json({ message: 'Removed' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

app.use('/api/cart', cartRouter);

// =====================================================
// Orders
// =====================================================
const ordersRouter = express.Router();

// GET /api/orders -> all orders of the logged-in user, with items
ordersRouter.get('/', auth, async (req, res) => {
  try {
    const [orders] = await pool.query(
      `SELECT o.id, o.order_number, o.status, o.total_amount,
              o.shipping_street, o.shipping_city, o.shipping_postal_code, o.shipping_country,
              o.delivery_date, o.created_at,
              pay.payment_method, pay.status AS payment_status
       FROM orders o
       LEFT JOIN payments pay ON pay.order_id = o.id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC, o.id DESC`,
      [req.user.id]
    );

    if (orders.length === 0) {
      return res.json([]);
    }

    const ids = orders.map(o => o.id);

    const [items] = await pool.query(
      `SELECT oi.id, oi.order_id, oi.product_id, oi.product_name, oi.quantity, oi.unit_price,
              oi.note_text, oi.note_color, oi.note_design,
              pi.image_url
       FROM order_items oi
       LEFT JOIN product_images pi ON pi.product_id = oi.product_id AND pi.is_primary = 1
       WHERE oi.order_id IN (?)
       ORDER BY oi.id`,
      [ids]
    );

    const result = orders.map(o => ({
      ...o,
      items: items.filter(i => i.order_id === o.id)
    }));

    res.json(result);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/orders -> checkout
ordersRouter.post('/', auth, async (req, res) => {
  const userId = req.user.id;
  const { street, city, postal_code, country, delivery_date, payment_method } = req.body;

  // ---- validate input ----
  const fields = [street, city, postal_code, country];
  if (!fields.every(v => v && String(v).trim())) {
    return res.status(400).json({ message: 'Please fill in the full shipping address' });
  }

  const allowedMethods = ['cash_on_delivery', 'bank_transfer'];
  if (!allowedMethods.includes(payment_method)) {
    return res.status(400).json({ message: 'Invalid payment method' });
  }

  let delivery = null;
  if (delivery_date) {
    const d = new Date(delivery_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (isNaN(d.getTime()) || d < today) {
      return res.status(400).json({ message: 'Invalid delivery date' });
    }
    delivery = delivery_date;
  }

  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // ---- read cart (lock rows so stock can't change meanwhile) ----
    const [items] = await conn.query(
      `SELECT c.id AS cart_id, ci.product_id, ci.quantity,
              ci.note_text, ci.note_color, ci.note_design,
              p.name, p.price, p.stock_quantity, p.is_active
       FROM carts c
       JOIN cart_items ci ON ci.cart_id = c.id
       JOIN products p ON p.id = ci.product_id
       WHERE c.user_id = ?
       FOR UPDATE`,
      [userId]
    );

    if (items.length === 0) {
      await conn.rollback();
      return res.status(400).json({ message: 'Your cart is empty' });
    }

    // ---- check stock and compute total (in cents) ----
    let totalCents = 0;
    for (const it of items) {
      if (!it.is_active || it.quantity > it.stock_quantity) {
        await conn.rollback();
        return res.status(409).json({ message: `Not enough stock for "${it.name}"` });
      }
      totalCents += Math.round(Number(it.price) * 100) * it.quantity;
    }
    const total = totalCents / 100;

    // ---- create order ----
    const orderNumber = 'FL-' + Date.now().toString().slice(-8) + Math.floor(Math.random() * 90 + 10);

    const [orderResult] = await conn.query(
      `INSERT INTO orders
        (user_id, order_number, status, total_amount,
         shipping_street, shipping_city, shipping_postal_code, shipping_country, delivery_date)
       VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
      [userId, orderNumber, total,
       String(street).trim(), String(city).trim(),
       String(postal_code).trim(), String(country).trim(), delivery]
    );
    const orderId = orderResult.insertId;

    // ---- items, stock, inventory log ----
    for (const it of items) {
      await conn.query(
        `INSERT INTO order_items
          (order_id, product_id, product_name, quantity, unit_price,
           note_text, note_color, note_design)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, it.product_id, it.name, it.quantity, it.price,
         it.note_text, it.note_color, it.note_design]
      );

      await conn.query(
        `UPDATE products SET stock_quantity = stock_quantity - ?
         WHERE id = ? AND stock_quantity >= ?`,
        [it.quantity, it.product_id, it.quantity]
      );

      await conn.query(
        `INSERT INTO inventory_movements (product_id, quantity_change, reason)
         VALUES (?, ?, ?)`,
        [it.product_id, -it.quantity, `Order ${orderNumber}`]
      );
    }

    // ---- payment record ----
    await conn.query(
      `INSERT INTO payments (order_id, payment_method, amount, status)
       VALUES (?, ?, ?, 'pending')`,
      [orderId, payment_method, total]
    );

    // ---- empty the cart ----
    await conn.query('DELETE FROM cart_items WHERE cart_id = ?', [items[0].cart_id]);

    await conn.commit();

    res.status(201).json({ message: 'Order placed', orderNumber, total });

    // ---- confirmation email (after the response, errors are only logged) ----
    try {
      const [[customer]] = await pool.query(
        'SELECT name, email FROM users WHERE id = ?', [userId]
      );

      await sendOrderEmails({
        orderNumber,
        total,
        payment_method,
        delivery_date: delivery,
        shipping: {
          street: String(street).trim(),
          city: String(city).trim(),
          postal_code: String(postal_code).trim(),
          country: String(country).trim()
        },
        items: items.map(it => ({
          name: it.name,
          price: it.price,
          quantity: it.quantity,
          note_text: it.note_text,
          note_color: it.note_color,
          note_design: it.note_design
        })),
        customerName: customer?.name || 'customer',
        customerEmail: customer?.email
      });
    } catch (mailError) {
      console.error('Order email failed:', mailError.message);
    }
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  } finally {
    conn.release();
  }
});

app.use('/api/orders', ordersRouter);

// =====================================================
// Categories (public)
// =====================================================
const categoriesRouter = express.Router();

// GET /api/categories -> groups with their children (navbar)
categoriesRouter.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, slug, description, parent_id FROM categories ORDER BY sort_order, name'
    );
    const tree = rows
      .filter(r => r.parent_id === null)
      .map(g => ({ ...g, children: rows.filter(c => c.parent_id === g.id) }));
    res.json(tree);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/categories/all/products -> every active bouquet
categoriesRouter.get('/all/products', async (req, res) => {
  try {
    const [products] = await pool.query(
      `SELECT p.*, pi.image_url
       FROM products p
       LEFT JOIN product_images pi ON pi.product_id = p.id AND pi.is_primary = 1
       WHERE p.is_active = 1
       ORDER BY p.created_at DESC`
    );
    res.json(products);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/categories/:slug -> category info + its products
categoriesRouter.get('/:slug', async (req, res) => {
  try {
    const [[category]] = await pool.query(
      'SELECT id, name, slug, description, parent_id FROM categories WHERE slug = ?',
      [req.params.slug]
    );
    if (!category) {
      return res.status(404).json({ message: 'Category not found' });
    }

    let parent = null;
    let related = [];
    if (category.parent_id) {
      const [[par]] = await pool.query(
        'SELECT name, slug FROM categories WHERE id = ?', [category.parent_id]
      );
      parent = par || null;
      [related] = await pool.query(
        'SELECT name, slug FROM categories WHERE parent_id = ? ORDER BY sort_order, name',
        [category.parent_id]
      );
    } else {
      [related] = await pool.query(
        'SELECT name, slug FROM categories WHERE parent_id = ? ORDER BY sort_order, name',
        [category.id]
      );
    }

    // a group shows the products of all its children
    const [childIds] = await pool.query(
      'SELECT id FROM categories WHERE parent_id = ?', [category.id]
    );
    const ids = [category.id, ...childIds.map(c => c.id)];

    const [products] = await pool.query(
      `SELECT p.*, pi.image_url
       FROM products p
       LEFT JOIN product_images pi ON pi.product_id = p.id AND pi.is_primary = 1
       WHERE p.is_active = 1
         AND p.id IN (SELECT product_id FROM product_categories WHERE category_id IN (?))
       ORDER BY p.created_at DESC`,
      [ids]
    );

    res.json({ category, parent, related, products });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

app.use('/api/categories', categoriesRouter);

// =====================================================
// Admin: categories and product categories
// =====================================================

// creates the new columns automatically (safe to run every time)
async function ensureSchema() {
  try {
    await pool.query(
      `ALTER TABLE categories
         ADD COLUMN IF NOT EXISTS parent_id INT(11) NULL DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS sort_order INT(11) NOT NULL DEFAULT 0`
    );
  } catch (e) {
    console.error('Schema check failed (columns):', e.message);
    return;
  }

  // the foreign key is optional, so a failure here does not matter
  try {
    const [fk] = await pool.query(
      `SELECT 1
       FROM information_schema.TABLE_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE()
         AND TABLE_NAME = 'categories'
         AND CONSTRAINT_NAME = 'categories_parent_fk'
         AND CONSTRAINT_TYPE = 'FOREIGN KEY'`
    );

    if (fk.length === 0) {
      await pool.query(
        `ALTER TABLE categories
           ADD CONSTRAINT categories_parent_fk
           FOREIGN KEY (parent_id) REFERENCES categories (id) ON DELETE SET NULL`
      );
    }
  } catch (e) {
    console.error('Foreign key skipped:', e.message);
  }
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

async function uniqueSlug(base) {
  const root = base || 'category';
  let slug = root;
  let n = 2;
  while (true) {
    const [rows] = await pool.query('SELECT id FROM categories WHERE slug = ?', [slug]);
    if (rows.length === 0) return slug;
    slug = `${root}-${n++}`;
  }
}

const DEFAULT_CATEGORIES = [
  { name: 'Congratulations', slug: 'congratulations', items: [
    ['Birthday', 'birthday'], ['Wedding', 'wedding'], ['Birth', 'birth'],
    ['Congratulations', 'congrats'], ['For Her', 'for-her'], ['For Him', 'for-him'] ] },
  { name: 'Special Days', slug: 'special-days', items: [
    ["New Year's Eve 31.12.", 'new-years-eve'], ["Valentine's Day 14.02.", 'valentines-day'],
    ["Women's Day 08.03.", 'womens-day'], ["Mother's Day", 'mothers-day'], ["Granny's Day", 'grannys-day'] ] },
  { name: 'Heartfelt Gestures', slug: 'heartfelt-gestures', items: [
    ['Love & Romance', 'love-romance'], ['Get well soon', 'get-well-soon'], ['Sympathy', 'sympathy-flowers'],
    ["I'm Sorry", 'im-sorry'], ['Just Because', 'just-because'], ['Thank You', 'thank-you'] ] },
  { name: 'Sympathy', slug: 'sympathy', items: [
    ['All Sympathy Products', 'all-sympathy'], ['Sympathy Bouquets', 'sympathy-bouquets'],
    ['Sympathy Wreaths', 'sympathy-wreaths'] ] }
];

const adminRouter = express.Router();
adminRouter.use(auth, adminOnly);

// GET /api/admin/check
adminRouter.get('/check', (req, res) => res.json({ ok: true }));

// POST /api/admin/categories  { name, description, parent_id }
adminRouter.post('/categories', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 100);
    const description = String(req.body.description || '').trim().slice(0, 1000) || null;
    const parentId = req.body.parent_id ? Number(req.body.parent_id) : null;

    if (name.length < 2) {
      return res.status(400).json({ message: 'Name must have at least 2 characters' });
    }

    if (parentId) {
      const [[parent]] = await pool.query(
        'SELECT id, parent_id FROM categories WHERE id = ?', [parentId]
      );
      if (!parent) return res.status(400).json({ message: 'Group not found' });
      if (parent.parent_id) {
        return res.status(400).json({ message: 'Choose a group, not an item, as parent' });
      }
    }

    const slug = await uniqueSlug(slugify(name));
    const [[m]] = await pool.query(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM categories WHERE parent_id <=> ?',
      [parentId]
    );

    await pool.query(
      'INSERT INTO categories (name, slug, description, parent_id, sort_order) VALUES (?, ?, ?, ?, ?)',
      [name, slug, description, parentId, m.next]
    );

    res.status(201).json({ message: 'Category added', slug });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/admin/categories/seed -> adds the default groups and items
adminRouter.post('/categories/seed', async (req, res) => {
  try {
    let order = 1;
    for (const g of DEFAULT_CATEGORIES) {
      await pool.query(
        `INSERT INTO categories (name, slug, parent_id, sort_order) VALUES (?, ?, NULL, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), parent_id = NULL, sort_order = VALUES(sort_order)`,
        [g.name, g.slug, order++]
      );
      const [[group]] = await pool.query('SELECT id FROM categories WHERE slug = ?', [g.slug]);

      let itemOrder = 1;
      for (const [itemName, itemSlug] of g.items) {
        await pool.query(
          `INSERT INTO categories (name, slug, parent_id, sort_order) VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE name = VALUES(name), parent_id = VALUES(parent_id), sort_order = VALUES(sort_order)`,
          [itemName, itemSlug, group.id, itemOrder++]
        );
      }
    }
    res.json({ message: 'Default categories added' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/admin/categories/:id  { name, description }
adminRouter.put('/categories/:id', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 100);
    const description = String(req.body.description || '').trim().slice(0, 1000) || null;
    if (name.length < 2) {
      return res.status(400).json({ message: 'Name must have at least 2 characters' });
    }
    await pool.query(
      'UPDATE categories SET name = ?, description = ? WHERE id = ?',
      [name, description, req.params.id]
    );
    res.json({ message: 'Category updated' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/admin/categories/:id (a group also deletes its items)
adminRouter.delete('/categories/:id', async (req, res) => {
  const id = Number(req.params.id);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [kids] = await conn.query('SELECT id FROM categories WHERE parent_id = ?', [id]);
    const ids = [id, ...kids.map(k => k.id)];

    await conn.query('DELETE FROM product_categories WHERE category_id IN (?)', [ids]);
    if (kids.length) {
      await conn.query('DELETE FROM categories WHERE parent_id = ?', [id]);
    }
    await conn.query('DELETE FROM categories WHERE id = ?', [id]);

    await conn.commit();
    res.json({ message: 'Category deleted' });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  } finally {
    conn.release();
  }
});

// GET /api/admin/products/:id/categories -> [categoryId, ...]
adminRouter.get('/products/:id/categories', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT category_id FROM product_categories WHERE product_id = ?',
      [req.params.id]
    );
    res.json(rows.map(r => r.category_id));
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/admin/products/:id/categories  { categoryIds: [] }
adminRouter.put('/products/:id/categories', async (req, res) => {
  const productId = Number(req.params.id);
  const wanted = Array.isArray(req.body.categoryIds)
    ? [...new Set(req.body.categoryIds.map(Number).filter(n => Number.isInteger(n) && n > 0))]
    : [];

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[product]] = await conn.query('SELECT id FROM products WHERE id = ?', [productId]);
    if (!product) {
      await conn.rollback();
      return res.status(404).json({ message: 'Product not found' });
    }

    await conn.query('DELETE FROM product_categories WHERE product_id = ?', [productId]);

    if (wanted.length) {
      const [valid] = await conn.query('SELECT id FROM categories WHERE id IN (?)', [wanted]);
      const values = valid.map(v => [productId, v.id]);
      if (values.length) {
        await conn.query('INSERT INTO product_categories (product_id, category_id) VALUES ?', [values]);
      }
    }

    await conn.commit();
    res.json({ message: 'Categories saved' });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  } finally {
    conn.release();
  }
});



// ===== Admin: edit & delete products =====
// Paste this whole block in server.js, right BEFORE the line:
//   app.use('/api/admin', adminRouter);

async function removeUploadIfUnused(filename) {
  if (!filename) return;
  const [[row]] = await pool.query(
    'SELECT COUNT(*) AS n FROM product_images WHERE image_url = ?', [filename]
  );
  if (row.n === 0) fs.unlink(path.join(uploadDir, path.basename(filename)), () => {});
}

function readProductBody(body) {
  const name = String(body.name || '').trim();
  const price = Number(body.price);
  const stock = Number(body.stock_quantity);
  if (!name || name.length > 200 || !(price >= 0) || !Number.isInteger(stock) || stock < 0) return null;
  return {
    name,
    description: String(body.description || ''),
    price,
    stock,
    active: Number(body.is_active) === 1 ? 1 : 0
  };
}

// PUT /api/admin/products/:id   (the image is optional)
adminRouter.put('/products/:id', upload.single('image'), async (req, res) => {
  const id = Number(req.params.id);
  const data = readProductBody(req.body);
  if (!data) {
    if (req.file) await removeUploadIfUnused(req.file.filename);
    return res.status(400).json({ message: 'Invalid product data' });
  }

  const conn = await pool.getConnection();
  let oldImages = [];
  try {
    await conn.beginTransaction();

    const [[old]] = await conn.query(
      'SELECT stock_quantity FROM products WHERE id = ? FOR UPDATE', [id]
    );
    if (!old) {
      await conn.rollback();
      if (req.file) await removeUploadIfUnused(req.file.filename);
      return res.status(404).json({ message: 'Product not found' });
    }

    await conn.query(
      `UPDATE products
       SET name = ?, description = ?, price = ?, stock_quantity = ?, is_active = ?
       WHERE id = ?`,
      [data.name, data.description, data.price, data.stock, data.active, id]
    );

    const diff = data.stock - old.stock_quantity;
    if (diff !== 0) {
      await conn.query(
        'INSERT INTO inventory_movements (product_id, quantity_change, reason) VALUES (?, ?, ?)',
        [id, diff, 'Manual change by admin']
      );
    }

    if (req.file) {
      const [imgs] = await conn.query('SELECT image_url FROM product_images WHERE product_id = ?', [id]);
      oldImages = imgs.map(i => i.image_url);
      await conn.query('DELETE FROM product_images WHERE product_id = ?', [id]);
      await conn.query(
        'INSERT INTO product_images (product_id, image_url, is_primary) VALUES (?, ?, 1)',
        [id, req.file.filename]
      );
    }

    await conn.commit();
    for (const f of oldImages) await removeUploadIfUnused(f);
    res.json({ message: 'Product updated' });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  } finally {
    conn.release();
  }
});

// DELETE /api/admin/products/:id
// Old orders keep their data: order_items stores the product name and price,
// so only its product_id link is cleared.
adminRouter.delete('/products/:id', async (req, res) => {
  const id = Number(req.params.id);
  const conn = await pool.getConnection();
  let images = [];
  try {
    await conn.beginTransaction();

    const [[product]] = await conn.query('SELECT id FROM products WHERE id = ? FOR UPDATE', [id]);
    if (!product) {
      await conn.rollback();
      return res.status(404).json({ message: 'Product not found' });
    }

    const [imgs] = await conn.query('SELECT image_url FROM product_images WHERE product_id = ?', [id]);
    images = imgs.map(i => i.image_url);

    await conn.query('UPDATE order_items SET product_id = NULL WHERE product_id = ?', [id]);
    await conn.query('DELETE FROM cart_items WHERE product_id = ?', [id]);
    await conn.query('DELETE FROM inventory_movements WHERE product_id = ?', [id]);
    await conn.query('DELETE FROM product_categories WHERE product_id = ?', [id]);
    await conn.query('DELETE FROM product_images WHERE product_id = ?', [id]);
    await conn.query('DELETE FROM products WHERE id = ?', [id]);

    await conn.commit();
    for (const f of images) await removeUploadIfUnused(f);
    res.json({ message: 'Product deleted' });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ message: 'Server error' });
  } finally {
    conn.release();
  }
});

app.use('/api/admin', adminRouter);

// =====================================================
// Contact form
// =====================================================
const contactHits = new Map(); // ip -> timestamps (max 5 messages per hour)

app.post('/api/contact', async (req, res) => {
  try {
    // trap field: bots fill it, people don't. Answer OK and do nothing
    if (req.body.website) {
      return res.json({ message: 'Sent' });
    }

    // simple rate limit
    const ip = req.ip;
    const now = Date.now();
    const recent = (contactHits.get(ip) || []).filter(t => now - t < 60 * 60 * 1000);
    if (recent.length >= 5) {
      return res.status(429).json({ message: 'Too many messages. Please try again later.' });
    }

    const name = String(req.body.name || '').trim().slice(0, 100);
    const email = String(req.body.email || '').trim().slice(0, 255);
    const subject = String(req.body.subject || '').trim().slice(0, 150);
    const message = String(req.body.message || '').trim().slice(0, 3000);

    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (name.length < 2 || !emailOk || message.length < 10) {
      return res.status(400).json({ message: 'Please check your name, email and message.' });
    }

    await sendContactEmail({ name, email, subject, message });

    recent.push(now);
    contactHits.set(ip, recent);

    res.json({ message: 'Sent' });
  } catch (e) {
    console.error('Contact email failed:', e.message);
    res.status(503).json({ message: 'We could not send your message right now. Please try again later.' });
  }
});


// =====================================================
// Start
// =====================================================
async function testDatabase() {
  try {
    const connection = await pool.getConnection();
    console.log('Connected to XAMPP database!');
    connection.release();
  } catch (error) {
    console.error('Database connection error:', error.message);
  }
}

ensureSchema();
testDatabase();

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
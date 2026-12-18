const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.MAIL_HOST,
  port: Number(process.env.MAIL_PORT) || 587,
  secure: String(process.env.MAIL_SECURE) === 'true',
  auth: {
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS
  }
});

// escape text so a customer can't inject HTML into the email
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const money = n => Number(n).toFixed(2).replace('.', ',') + ' €';

const PAYMENT_LABELS = {
  cash_on_delivery: 'Pay on delivery',
  bank_transfer: 'Bank transfer'
};

const NOTE_DESIGNS = {
  classic:  { bg: '#fffdf7', border: '2px solid #d6c9a8', font: 'Georgia, serif' },
  romantic: { bg: '#fff0f3', border: '2px dashed #f4a6b7', font: "'Brush Script MT', cursive" },
  elegant:  { bg: '#ffffff', border: '3px double #b8962e', font: "'Times New Roman', serif" },
  spring:   { bg: '#f1fbef', border: '2px solid #9ad18b', font: "'Comic Sans MS', cursive" },
  modern:   { bg: '#f3f4f6', border: '1px solid #9ca3af', font: 'Arial, sans-serif' }
};

function buildOrderHtml(order, forShop) {
  const rows = order.items.map(it => {
    const d = NOTE_DESIGNS[it.note_design] || NOTE_DESIGNS.classic;
    const color = /^#[0-9a-fA-F]{6}$/.test(it.note_color) ? it.note_color : '#1f2937';

    const note = it.note_text
      ? `<div style="margin-top:8px;padding:10px 14px;background:${d.bg};border:${d.border};
                     border-radius:10px;font-family:${d.font};color:${color};font-size:16px;">
           ${esc(it.note_text)}
         </div>`
      : '';

    return `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid #eee;">
          <div style="font-weight:bold;">${esc(it.name)}</div>
          <div style="color:#777;font-size:13px;">${money(it.price)} × ${it.quantity}</div>
          ${note}
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;vertical-align:top;">
          ${money(Number(it.price) * it.quantity)}
        </td>
      </tr>`;
  }).join('');

  const delivery = order.delivery_date
    ? new Date(order.delivery_date).toLocaleDateString('de-DE')
    : 'Not chosen';

  const title = forShop
    ? `New order ${esc(order.orderNumber)}`
    : 'Thank you for your order! 🌸';

  const intro = forShop
    ? `${esc(order.customerName)} (${esc(order.customerEmail)}) placed a new order.`
    : `Hi ${esc(order.customerName)}, we received your order and will prepare your flowers with care.`;

  return `
  <div style="background:#faf6f2;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#25231f;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;">

      <div style="background:#25231f;color:#ffffff;padding:24px;text-align:center;">
        <div style="font-family:Georgia,serif;font-size:22px;letter-spacing:3px;">CALIFORNIA</div>
        <div style="font-family:Georgia,serif;font-style:italic;">Flowers</div>
      </div>

      <div style="padding:28px;">
        <h1 style="margin:0 0 8px;font-size:24px;">${title}</h1>
        <p style="margin:0 0 20px;color:#555;">${intro}</p>

        <p style="margin:0 0 4px;"><strong>Order number:</strong> ${esc(order.orderNumber)}</p>
        <p style="margin:0 0 20px;"><strong>Payment:</strong> ${esc(PAYMENT_LABELS[order.payment_method] || order.payment_method)}</p>

        <table style="width:100%;border-collapse:collapse;">${rows}</table>

        <p style="text-align:right;font-size:20px;margin:16px 0 24px;">
          <strong>Total: ${money(order.total)}</strong>
        </p>

        <div style="background:#faf6f2;border-radius:12px;padding:16px;margin-bottom:16px;">
          <div style="font-weight:bold;margin-bottom:6px;">Delivery address</div>
          ${esc(order.shipping.street)}<br>
          ${esc(order.shipping.postal_code)} ${esc(order.shipping.city)}<br>
          ${esc(order.shipping.country)}
          <div style="margin-top:8px;color:#555;">Delivery date: ${esc(delivery)}</div>
        </div>

        ${order.payment_method === 'bank_transfer' && !forShop
          ? '<p style="color:#555;">You chose bank transfer. We will send you the bank details in a separate message.</p>'
          : ''}

        <p style="color:#999;font-size:12px;margin-top:24px;">
          You can see all your orders in your account on our website.
        </p>
      </div>
    </div>
  </div>`;
}

function buildOrderText(order) {
  const lines = order.items.map(it =>
    `- ${it.name} x${it.quantity}  ${money(Number(it.price) * it.quantity)}` +
    (it.note_text ? `\n  Note: ${it.note_text}` : '')
  );
  return [
    `Thank you for your order, ${order.customerName}!`,
    `Order number: ${order.orderNumber}`,
    '',
    ...lines,
    '',
    `Total: ${money(order.total)}`,
    '',
    `Delivery: ${order.shipping.street}, ${order.shipping.postal_code} ${order.shipping.city}, ${order.shipping.country}`
  ].join('\n');
}

// order = { orderNumber, total, payment_method, delivery_date, shipping, items, customerName, customerEmail }
async function sendOrderEmails(order) {
  if (!process.env.MAIL_HOST || !process.env.MAIL_USER) {
    console.warn('Email not configured (MAIL_HOST / MAIL_USER missing): skipped.');
    return;
  }

  const from = process.env.MAIL_FROM || process.env.MAIL_USER;

  // 1) confirmation to the customer
  await transporter.sendMail({
    from,
    to: order.customerEmail,
    subject: `Your order ${order.orderNumber} 🌸`,
    text: buildOrderText(order),
    html: buildOrderHtml(order, false)
  });

  // 2) notification to the shop
  if (process.env.SHOP_EMAIL) {
    await transporter.sendMail({
      from,
      to: process.env.SHOP_EMAIL,
      subject: `New order ${order.orderNumber} - ${money(order.total)}`,
      html: buildOrderHtml(order, true)
    });
  }
}


// message from the contact page: goes to the shop
async function sendContactEmail({ name, email, subject, message }) {
  if (!process.env.MAIL_HOST || !process.env.MAIL_USER || !process.env.SHOP_EMAIL) {
    throw new Error('Email not configured');
  }

  const from = process.env.MAIL_FROM || process.env.MAIL_USER;
  const cleanSubject = String(subject || '').replace(/[\r\n]+/g, ' ').trim() || 'New message';

  await transporter.sendMail({
    from,
    to: process.env.SHOP_EMAIL,
    replyTo: email,                       // you can answer with "Reply"
    subject: `Contact form: ${cleanSubject}`,
    text: `From: ${name} <${email}>\n\n${message}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;background:#faf6f2;color:#25231f;">
        <h2 style="margin:0 0 12px;">New message from the website</h2>
        <p style="margin:0 0 4px;"><strong>Name:</strong> ${esc(name)}</p>
        <p style="margin:0 0 4px;"><strong>Email:</strong> ${esc(email)}</p>
        <p style="margin:0 0 16px;"><strong>Subject:</strong> ${esc(cleanSubject)}</p>
        <div style="background:#ffffff;border-radius:12px;padding:16px;white-space:pre-wrap;">${esc(message)}</div>
      </div>`
  });
}

module.exports = { sendOrderEmails, sendContactEmail };
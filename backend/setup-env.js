// Creates backend/.env from backend/.env.example the first time the server starts.
// The .env file stays out of GitHub (it is in .gitignore), so every fresh download needs one.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const envPath = path.join(__dirname, '.env');
const examplePath = path.join(__dirname, '.env.example');

if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
  let text = fs.readFileSync(examplePath, 'utf8');
  const secret = crypto.randomBytes(32).toString('hex');
  text = text.replace(/^JWT_SECRET=.*$/m, 'JWT_SECRET=' + secret);
  fs.writeFileSync(envPath, text);
  console.log('Created backend/.env from .env.example (default XAMPP settings).');
  console.log('If your MySQL has a password, set DB_PASSWORD in backend/.env and restart.');
}

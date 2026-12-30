const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const FILE = path.join(__dirname, 'data', 'enquiries.json');


app.use(express.json({ limit: '10kb' }));


['css', 'js', 'assets'].forEach((dir) => {
  app.use(`/${dir}`, express.static(path.join(__dirname, dir)));
});
app.get(['/', '/:page.html'], (req, res, next) => {
  const file = `${req.params.page || 'index'}.html`;
  res.sendFile(file, { root: __dirname }, (err) => err && next(err));
});


app.post('/api/enquiries', (req, res) => {
  const body = req.body || {};
  const get = (key) => (typeof body[key] === 'string' ? body[key].trim() : '');
  const data = {
    name: get('name'),
    email: get('email'),
    phone: get('phone'),
    type: get('type'),
    message: get('message')
  };

  const valid = data.name.length >= 2
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
    && /^\+?[0-9\s-]{10,15}$/.test(data.phone)
    && ['product', 'bulk', 'visit', 'other'].includes(data.type)
    && data.message.length >= 5;

  if (!valid) return res.status(400).json({ success: false });

  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const list = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
  list.push({ ...data, createdAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) });
  fs.writeFileSync(FILE, JSON.stringify(list, null, 2));

  res.status(201).json({ success: true });
});

// Product stock (admin only)
const STOCK_FILE = path.join(__dirname, 'data', 'stock.json');
const PRODUCTS = {
  'Eggs': 'nos', 'Vegetables': 'kg', 'Fruits': 'kg',
  'Crops': 'kg', 'Poultry Birds': 'nos', 'Goats': 'nos'
};
const isAdmin = (req) => Boolean(process.env.ADMIN_PASSWORD)
  && req.get('x-admin-password') === process.env.ADMIN_PASSWORD;
const readStock = () => fs.existsSync(STOCK_FILE)
  ? JSON.parse(fs.readFileSync(STOCK_FILE, 'utf8')) : {};

app.get('/api/admin/stock', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ success: false });
  const stock = readStock();
  res.json(Object.entries(PRODUCTS).map(([name, unit]) => ({ name, unit, quantity: stock[name] ?? null })));
});

app.put('/api/admin/stock', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ success: false });
  const { product, quantity } = req.body || {};
  if (!Object.hasOwn(PRODUCTS, product) || !Number.isInteger(quantity) || quantity < 0) {
    return res.status(400).json({ success: false });
  }
  const stock = readStock();
  stock[product] = quantity;
  fs.mkdirSync(path.dirname(STOCK_FILE), { recursive: true });
  fs.writeFileSync(STOCK_FILE, JSON.stringify(stock, null, 2));
  res.json({ success: true });
});

// Website images: every image position is changed separately
const IMAGE_FILE = path.join(__dirname, 'data', 'images.json');
const UPLOADS = path.join(__dirname, 'assets', 'uploads');
const readImages = () => fs.existsSync(IMAGE_FILE)
  ? JSON.parse(fs.readFileSync(IMAGE_FILE, 'utf8')) : {};

function siteImages() {
  const list = [];
  fs.readdirSync(__dirname)
    .filter((f) => f.endsWith('.html') && f !== 'admin.html')
    .forEach((page) => {
      const html = fs.readFileSync(path.join(__dirname, page), 'utf8')
        .replace(/<!--[\s\S]*?-->/g, '');
      (html.match(/<img\b[^>]*\ssrc="[^"]*"[^>]*>/g) || []).forEach((tag, index) => {
        list.push({
          key: `${page}#${index}`,
          page,
          number: index + 1,
          src: tag.match(/\ssrc="([^"]*)"/)[1],
          label: (tag.match(/\salt="([^"]*)"/) || [])[1] || 'Image'
        });
      });
    });
  return list;
}

app.get('/api/images', (req, res) => res.set('Cache-Control', 'no-store').json(readImages()));

app.get('/api/admin/images', (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ success: false });
  const changed = readImages();
  res.json(siteImages().map((item) => ({ ...item, current: changed[item.key] || item.src })));
});

const checkAdmin = (req, res, next) => isAdmin(req) ? next() : res.status(401).json({ success: false });
const rawImage = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '3mb' });

app.put('/api/admin/images', checkAdmin, rawImage, (req, res) => {
  const { key } = req.query;
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[req.get('content-type')];
  if (!siteImages().some((i) => i.key === key) || !ext || !Buffer.isBuffer(req.body) || !req.body.length) {
    return res.status(400).json({ success: false });
  }
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.mkdirSync(path.dirname(IMAGE_FILE), { recursive: true });
  const name = `${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS, name), req.body);
  const changed = readImages();
  changed[key] = `assets/uploads/${name}`;
  fs.writeFileSync(IMAGE_FILE, JSON.stringify(changed, null, 2));
  res.json({ success: true });
});

app.use((err, req, res, next) => res.status(err.status || 500).send('Request failed'));

app.listen(PORT, (error) => {
  if (error) return console.log('Server start aagala:', error.message);
  console.log(`http://localhost:${PORT}`);
});

// Admin: view enquiries (password needed)
app.get('/api/admin/enquiries', (req, res) => {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || req.get('x-admin-password') !== password) {
    return res.status(401).json({ success: false });
  }
  const list = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
  res.set('Cache-Control', 'no-store').json(list);
});
console.log('Admin password set:', Boolean(process.env.ADMIN_PASSWORD));
// server.js — EyeEase Early Access Backend
// Stack: Node.js + Express + @replit/database + CSV logging
// Deploy on Replit — set port via env or defaults to 3000
//
// Optional Firebase Integration (commented out):
// npm install firebase-admin
// Set FIREBASE_CONFIG env var with your Firebase config JSON

const express = require('express');
const path = require('path');
const fs = require('fs');
const Database = require('@replit/database');

// ── FIREBASE (Optional - Uncomment to enable) ───────────────────────────────
// const admin = require('firebase-admin');
//
// const firebaseConfig = process.env.FIREBASE_CONFIG
//   ? JSON.parse(process.env.FIREBASE_CONFIG)
//   : null;
//
// let firebaseDb = null;
// if (firebaseConfig) {
//   admin.initializeApp({
//     credential: admin.credential.cert(firebaseConfig),
//     databaseURL: firebaseConfig.databaseURL || 'https://your-project.firebaseio.com'
//   });
//   firebaseDb = admin.database();
//   console.log('[Firebase] Connected to Realtime Database');
// }
// ────────────────────────────────────────────────────────────────────────────

const app = express();
const db = new Database();
const PORT = process.env.PORT || 3000;
const CSV_FILE = path.join(__dirname, 'registrants.csv');

// Initialize CSV file with headers if it doesn't exist
if (!fs.existsSync(CSV_FILE)) {
  fs.writeFileSync(CSV_FILE, 'First Name,Email,Screen Time,Registered At\n');
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'))); // put index.html in /public
app.use(express.static(__dirname)); // Serve files from root directory (admin.html, etc.)

// ── POST /register ──────────────────────────────────────────────────────────
app.post('/register', async (req, res) => {
  const { firstname, email, screentime } = req.body;

  // Basic validation
  if (!firstname || typeof firstname !== 'string' || firstname.trim().length === 0) {
    return res.status(400).json({ message: 'First name is required.' });
  }
  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ message: 'A valid email address is required.' });
  }

  const cleanEmail    = email.trim().toLowerCase();
  const cleanName     = firstname.trim();
  const cleanScreen   = screentime || 'not specified';
  const key           = `registrant:${cleanEmail}`;

  try {
    // Prevent duplicate registrations
    const existing = await db.get(key);
    if (existing) {
      return res.status(409).json({ message: 'This email is already registered.' });
    }

    // Store registration
    await db.set(key, {
      firstname: cleanName,
      email: cleanEmail,
      screentime: cleanScreen,
      registeredAt: new Date().toISOString(),
    });

    // Also maintain an ordered list for easy export
    const listKey = 'registrants:list';
    let list = (await db.get(listKey)) || [];
    list.push({ firstname: cleanName, email: cleanEmail, screentime: cleanScreen, registeredAt: new Date().toISOString() });
    await db.set(listKey, list);

    // Log to CSV file
    const timestamp = new Date().toISOString();
    const csvRow = `"${cleanName}","${cleanEmail}","${cleanScreen}","${timestamp}"\n`;
    fs.appendFileSync(CSV_FILE, csvRow);

    // ── OPTIONAL: Log to Firebase Realtime Database ────────────────────────
    // Uncomment to sync registrations to Firebase
    // if (firebaseDb) {
    //   const fbKey = `registrants/${cleanEmail}`;
    //   await firebaseDb.ref(fbKey).set({
    //     firstname: cleanName,
    //     email: cleanEmail,
    //     screentime: cleanScreen,
    //     registeredAt: timestamp
    //   });
    // }
    // ────────────────────────────────────────────────────────────────────────

    console.log(`[register] + ${cleanName} <${cleanEmail}>`);
    return res.status(200).json({ message: 'Success' });

  } catch (err) {
    console.error('[register] DB error:', err);
    return res.status(500).json({ message: 'Server error. Please try again.' });
  }
});

// ── GET /admin/registrants ── (protect this in production!)
// Add a secret header check or IP whitelist before going live
app.get('/admin/registrants', async (req, res) => {
  const secret = req.headers['x-admin-secret'];
  if (secret !== process.env.ADMIN_SECRET) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  try {
    const list = (await db.get('registrants:list')) || [];
    return res.json({ count: list.length, registrants: list });
  } catch (err) {
    return res.status(500).json({ message: 'Could not fetch registrants.' });
  }
});

// ── GET /admin/registrants.csv ── Download CSV file
app.get('/admin/registrants.csv', (req, res) => {
  const secret = req.headers['x-admin-secret'];
  if (secret !== process.env.ADMIN_SECRET) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  try {
    const csvContent = fs.readFileSync(CSV_FILE, 'utf8');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="registrants.csv"');
    res.send(csvContent);
  } catch (err) {
    return res.status(500).json({ message: 'Could not fetch CSV file.' });
  }
});

// ── GET /admin/registrants/firebase ── (Optional Firebase sync endpoint)
// Uncomment to fetch from Firebase instead of local database
// app.get('/admin/registrants/firebase', async (req, res) => {
//   const secret = req.headers['x-admin-secret'];
//   if (secret !== process.env.ADMIN_SECRET) {
//     return res.status(401).json({ message: 'Unauthorized' });
//   }
//   if (!firebaseDb) {
//     return res.status(400).json({ message: 'Firebase not configured' });
//   }
//   try {
//     const snapshot = await firebaseDb.ref('registrants').once('value');
//     const registrants = snapshot.val() || {};
//     const registrantsList = Object.values(registrants);
//     return res.json({ count: registrantsList.length, registrants: registrantsList });
//   } catch (err) {
//     console.error('[firebase] Error fetching:', err);
//     return res.status(500).json({ message: 'Could not fetch from Firebase.' });
//   }
// });

app.listen(PORT, () => {
  console.log(`EyeEase server running on port ${PORT}`);
});

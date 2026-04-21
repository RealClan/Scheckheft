import express from 'express';
import cors from 'cors';
import { createServer as createViteServer } from 'vite';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.NODE_ENV === 'production' 
  ? path.join(__dirname, 'data', 'subboss_service.db')
  : 'subboss_service.db';

// Ensure data directory exists in production
if (process.env.NODE_ENV === 'production') {
  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
}

const db = new Database(dbPath);

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS vehicles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    model TEXT NOT NULL,
    year TEXT NOT NULL,
    currentMileage INTEGER NOT NULL,
    type TEXT NOT NULL,
    tasks TEXT -- JSON array
  );
`);

// Migration: Add tasks column if it doesn't exist
const info = db.prepare("PRAGMA table_info(vehicles)").all() as any[];
const hasTasks = info.some(col => col.name === 'tasks');
if (!hasTasks) {
  db.exec("ALTER TABLE vehicles ADD COLUMN tasks TEXT");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS history (
    id TEXT PRIMARY KEY,
    vehicleId TEXT NOT NULL,
    date TEXT NOT NULL,
    mileage INTEGER NOT NULL,
    roundedMileage INTEGER NOT NULL,
    tasks TEXT NOT NULL, -- JSON array
    notes TEXT,
    attachments TEXT, -- JSON array
    FOREIGN KEY (vehicleId) REFERENCES vehicles(id) ON DELETE CASCADE
  );
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '50mb' })); // Increased limit for attachments

  // API Routes
  app.get('/api/vehicles', (req, res) => {
    try {
      const vehicles = db.prepare('SELECT * FROM vehicles').all();
      const history = db.prepare('SELECT * FROM history').all();
      
      const combined = (vehicles as any[]).map(v => ({
        ...v,
        tasks: JSON.parse(v.tasks || '[]'),
        history: (history as any[])
          .filter(h => h.vehicleId === v.id)
          .map(h => ({
            ...h,
            tasks: JSON.parse(h.tasks),
            attachments: JSON.parse(h.attachments || '[]')
          }))
      }));
      
      res.json(combined);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch' });
    }
  });

  app.post('/api/vehicles', (req, res) => {
    const { id, name, model, year, currentMileage, type, tasks } = req.body;
    try {
      db.prepare('INSERT INTO vehicles (id, name, model, year, currentMileage, type, tasks) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, name, model, year, currentMileage, type, JSON.stringify(tasks || []));
      res.status(201).json({ id });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Save failed' });
    }
  });

  app.delete('/api/vehicles/:id', (req, res) => {
    try {
      db.prepare('DELETE FROM vehicles WHERE id = ?').run(req.params.id);
      res.sendStatus(204);
    } catch (err) {
      res.status(500).json({ error: 'Delete failed' });
    }
  });

  app.post('/api/history', (req, res) => {
    const { id, vehicleId, date, mileage, roundedMileage, tasks, notes, attachments } = req.body;
    try {
      db.prepare('INSERT INTO history (id, vehicleId, date, mileage, roundedMileage, tasks, notes, attachments) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, vehicleId, date, mileage, roundedMileage, JSON.stringify(tasks), notes, JSON.stringify(attachments || []));
      res.status(201).json({ id });
    } catch (err) {
      res.status(500).json({ error: 'Log entry failed' });
    }
  });

  app.patch('/api/history/:id', (req, res) => {
    const { date, mileage, roundedMileage, tasks, notes, attachments } = req.body;
    try {
      db.prepare('UPDATE history SET date = ?, mileage = ?, roundedMileage = ?, tasks = ?, notes = ?, attachments = ? WHERE id = ?')
        .run(date, mileage, roundedMileage, JSON.stringify(tasks), notes, JSON.stringify(attachments || []), req.params.id);
      res.sendStatus(200);
    } catch (err) {
      res.status(500).json({ error: 'Update failed' });
    }
  });

  app.delete('/api/history/:id', (req, res) => {
    try {
      db.prepare('DELETE FROM history WHERE id = ?').run(req.params.id);
      res.sendStatus(204);
    } catch (err) {
      res.status(500).json({ error: 'Delete failed' });
    }
  });

  app.patch('/api/vehicles/:id', (req, res) => {
    const { name, model, year, currentMileage, type, tasks } = req.body;
    try {
      db.prepare('UPDATE vehicles SET name = ?, model = ?, year = ?, currentMileage = ?, type = ?, tasks = ? WHERE id = ?')
        .run(name, model, year, currentMileage, type, JSON.stringify(tasks || []), req.params.id);
      res.sendStatus(200);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Update failed' });
    }
  });

  app.patch('/api/vehicles/:id/mileage', (req, res) => {
    const { currentMileage } = req.body;
    try {
      db.prepare('UPDATE vehicles SET currentMileage = ? WHERE id = ?').run(currentMileage, req.params.id);
      res.sendStatus(200);
    } catch (err) {
      res.status(500).json({ error: 'Update failed' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer();

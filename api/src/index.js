const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const callsignLookup = require('./services/callsignLookup');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  pingTimeout: 60000,
  pingInterval: 25000
});

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

const JWT_SECRET = process.env.JWT_SECRET || 'aurora_dev_secret';
const ADMIN_CALLSIGN = process.env.ADMIN_CALLSIGN || 'N0CALL';
const CLUB_CALLSIGN = process.env.CLUB_CALLSIGN || null;

app.use(cors());
app.use(express.json());

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) return res.sendStatus(401);
  
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
};

const requireAdmin = (req, res, next) => {
  if (!req.user.isAdmin) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

app.post('/api/auth/login', async (req, res) => {
  const { callsign } = req.body;
  const upperCallsign = callsign?.toUpperCase().trim();
  
  if (!upperCallsign) {
    return res.status(400).json({ error: 'Callsign required' });
  }
  
  try {
    const result = await pool.query(
      'SELECT * FROM whitelist WHERE callsign = $1',
      [upperCallsign]
    );
    
    if (result.rows.length === 0) {
      return res.status(403).json({ error: 'Callsign not authorized' });
    }
    
    const user = result.rows[0];
    const token = jwt.sign(
      { callsign: upperCallsign, isAdmin: user.is_admin },
      JWT_SECRET,
      { expiresIn: '24h' }
    );
    
    res.json({ token, callsign: upperCallsign, isAdmin: user.is_admin });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/contacts', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM contacts ORDER BY timestamp DESC LIMIT 500'
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching contacts:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/contacts', authenticateToken, async (req, res) => {
  const { contactCallsign, frequency, mode, class: qsoClass, section } = req.body;
  const operatorCallsign = req.user.callsign;
  const stationCallsign = CLUB_CALLSIGN || operatorCallsign;
  
  if (!contactCallsign || !frequency || !mode || !qsoClass || !section) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  
  try {
    const lookup = await callsignLookup.lookup(pool, contactCallsign.toUpperCase());
    
    const result = await pool.query(
      `INSERT INTO contacts 
       (station_callsign, operator_callsign, contact_callsign, frequency, mode, class, section, contact_grid, contact_lat, contact_lon, contact_city, contact_state)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        stationCallsign,
        operatorCallsign,
        contactCallsign.toUpperCase(),
        frequency,
        mode.toUpperCase(),
        qsoClass.toUpperCase(),
        section.toUpperCase(),
        lookup?.grid_square || null,
        lookup?.latitude || null,
        lookup?.longitude || null,
        lookup?.city || null,
        lookup?.state || null
      ]
    );
    
    const contact = result.rows[0];
    io.emit('newContact', contact);
    res.status(201).json(contact);
  } catch (err) {
    console.error('Error creating contact:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/contacts/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { contactCallsign, frequency, mode, class: qsoClass, section } = req.body;
  
  if (!contactCallsign || !frequency || !mode || !qsoClass || !section) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  
  try {
    const result = await pool.query(
      `UPDATE contacts 
       SET contact_callsign = $1, frequency = $2, mode = $3, class = $4, section = $5
       WHERE id = $6
       RETURNING *`,
      [
        contactCallsign.toUpperCase(),
        frequency,
        mode.toUpperCase(),
        qsoClass.toUpperCase(),
        section.toUpperCase(),
        id
      ]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Contact not found' });
    }
    
    const contact = result.rows[0];
    io.emit('contactUpdated', contact);
    res.json(contact);
  } catch (err) {
    console.error('Error updating contact:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.delete('/api/contacts/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  
  try {
    const result = await pool.query(
      'DELETE FROM contacts WHERE id = $1 RETURNING id',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Contact not found' });
    }
    
    io.emit('contactDeleted', { id: parseInt(id) });
    res.json({ success: true });
  } catch (err) {
    console.error('Error creating contact:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/callsign/:callsign', authenticateToken, async (req, res) => {
  const { callsign } = req.params;
  
  try {
    const lookup = await callsignLookup.lookup(pool, callsign.toUpperCase());
    if (lookup) {
      res.json(lookup);
    } else {
      res.status(404).json({ error: 'Callsign not found' });
    }
  } catch (err) {
    console.error('Lookup error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/admin/whitelist', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM whitelist ORDER BY callsign');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching whitelist:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/admin/whitelist', authenticateToken, requireAdmin, async (req, res) => {
  const { callsign, isAdmin } = req.body;
  const upperCallsign = callsign?.toUpperCase().trim();
  
  if (!upperCallsign) {
    return res.status(400).json({ error: 'Callsign required' });
  }
  
  try {
    const result = await pool.query(
      'INSERT INTO whitelist (callsign, is_admin) VALUES ($1, $2) ON CONFLICT (callsign) DO UPDATE SET is_admin = $2 RETURNING *',
      [upperCallsign, isAdmin || false]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error adding to whitelist:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.delete('/api/admin/whitelist/:callsign', authenticateToken, requireAdmin, async (req, res) => {
  const { callsign } = req.params;
  
  try {
    await pool.query('DELETE FROM whitelist WHERE callsign = $1', [callsign.toUpperCase()]);
    res.sendStatus(204);
  } catch (err) {
    console.error('Error removing from whitelist:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/stats', authenticateToken, async (req, res) => {
  try {
    const stats = await pool.query(`
      SELECT 
        COUNT(*) as total_contacts,
        COUNT(DISTINCT contact_callsign) as unique_callsigns,
        COUNT(DISTINCT section) as unique_sections,
        COUNT(DISTINCT mode) as modes_used
      FROM contacts
    `);
    res.json(stats.rows[0]);
  } catch (err) {
    console.error('Error fetching stats:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/sections', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT section, COUNT(*) as count
      FROM contacts
      GROUP BY section
      ORDER BY section
    `);
    const sectionCounts = {};
    result.rows.forEach(row => {
      sectionCounts[row.section] = parseInt(row.count);
    });
    res.json(sectionCounts);
  } catch (err) {
    console.error('Error fetching section stats:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/settings', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT key, value FROM settings');
    const settings = {};
    result.rows.forEach(row => {
      settings[row.key] = row.value;
    });
    res.json(settings);
  } catch (err) {
    console.error('Error fetching settings:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/settings', authenticateToken, requireAdmin, async (req, res) => {
  const { settings } = req.body;
  
  try {
    for (const [key, value] of Object.entries(settings)) {
      await pool.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
        [key, value]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Error updating settings:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/objectives', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM objectives');
    const objectives = {};
    result.rows.forEach(row => {
      objectives[row.id] = {
        completed: row.completed,
        autoDetected: row.auto_detected,
        completedAt: row.completed_at,
        notes: row.notes
      };
    });
    res.json(objectives);
  } catch (err) {
    console.error('Error fetching objectives:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/objectives/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { completed, autoDetected, notes } = req.body;
  
  try {
    await pool.query(
      `INSERT INTO objectives (id, completed, auto_detected, completed_at, notes)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET 
         completed = $2, 
         auto_detected = $3,
         completed_at = $4,
         notes = $5`,
      [id, completed, autoDetected || false, completed ? new Date() : null, notes || null]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('Error updating objective:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

const initAdmin = async () => {
  try {
    await pool.query(
      'INSERT INTO whitelist (callsign, is_admin) VALUES ($1, true) ON CONFLICT (callsign) DO UPDATE SET is_admin = true',
      [ADMIN_CALLSIGN]
    );
    console.log(`Admin callsign ${ADMIN_CALLSIGN} initialized`);
  } catch (err) {
    console.error('Error initializing admin:', err);
  }
};

io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      socket.user = decoded;
      next();
    } catch (err) {
      next(new Error('Authentication error'));
    }
  } else {
    next(new Error('Authentication error'));
  }
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id, socket.user?.callsign);
  
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, async () => {
  console.log(`Aurora API running on port ${PORT}`);
  await initAdmin();
});

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const callsignLookup = require('./services/callsignLookup');
const adifService = require('./services/adifService');

function gridToLatLon(grid) {
  if (!grid || grid.length < 4) return null;
  grid = grid.toUpperCase();
  
  const lon = (grid.charCodeAt(0) - 65) * 20 - 180;
  const lat = (grid.charCodeAt(1) - 65) * 10 - 90;
  const lonSub = parseInt(grid[2]) * 2;
  const latSub = parseInt(grid[3]);
  
  let finalLon = lon + lonSub + 1;
  let finalLat = lat + latSub + 0.5;
  
  if (grid.length >= 6) {
    const lonSubSub = (grid.charCodeAt(4) - 65) * (2 / 24);
    const latSubSub = (grid.charCodeAt(5) - 65) * (1 / 24);
    finalLon = lon + lonSub + lonSubSub + (1 / 24);
    finalLat = lat + latSub + latSubSub + (0.5 / 24);
  }
  
  return { lat: finalLat, lon: finalLon };
}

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
  const { contactCallsign, frequency, mode, class: qsoClass, section, gridsquare, time } = req.body;
  const operatorCallsign = req.user.callsign;
  const stationCallsign = CLUB_CALLSIGN || operatorCallsign;
  
  if (!contactCallsign || !frequency || !mode || !qsoClass || !section) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  
  try {
    const lookup = await callsignLookup.lookup(pool, contactCallsign.toUpperCase());
    
    const contactCity = lookup?.city || null;
    const contactState = lookup?.state || null;

    // Manually entered gridsquare takes priority; fall back to lookup value
    let contactGrid = gridsquare
      ? gridsquare.toUpperCase()
      : (lookup?.grid_square || null);

    // Derive lat/lon: if the user supplied a grid, always convert from that so
    // the map pin matches the grid they entered. Otherwise use lookup coords.
    let contactLat = null;
    let contactLon = null;
    if (contactGrid) {
      const coords = gridToLatLon(contactGrid);
      if (coords) {
        contactLat = coords.lat;
        contactLon = coords.lon;
      }
    }
    if (!contactLat || !contactLon) {
      contactLat = lookup?.latitude || null;
      contactLon = lookup?.longitude || null;
    }
    
    // Use provided timestamp or default to now
    const timestamp = time ? new Date(time) : new Date();

    // Stamp contest_type from current settings
    const settingsResult = await pool.query("SELECT value FROM settings WHERE key = 'event_type'");
    const contestType = settingsResult.rows[0]?.value || 'WFD';
    
    const result = await pool.query(
      `INSERT INTO contacts 
       (station_callsign, operator_callsign, contact_callsign, frequency, mode, class, section, contest_type, contact_grid, contact_lat, contact_lon, contact_city, contact_state, timestamp)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [
        stationCallsign,
        operatorCallsign,
        contactCallsign.toUpperCase(),
        frequency,
        mode.toUpperCase(),
        qsoClass.toUpperCase(),
        section.toUpperCase(),
        contestType,
        contactGrid,
        contactLat,
        contactLon,
        contactCity,
        contactState,
        timestamp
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
  const { contactCallsign, frequency, mode, class: qsoClass, section, gridsquare, time, operatorCallsign } = req.body;
  
  if (!contactCallsign || !frequency || !mode || !qsoClass || !section) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  
  try {
    let contactGrid = gridsquare ? gridsquare.toUpperCase() : null;
    let contactLat = null;
    let contactLon = null;
    
    // If gridsquare provided, convert to lat/lon
    if (contactGrid) {
      const coords = gridToLatLon(contactGrid);
      if (coords) {
        contactLat = coords.lat;
        contactLon = coords.lon;
      }
    }
    
    const timestamp = time ? new Date(time) : null;
    const operator = operatorCallsign ? operatorCallsign.toUpperCase() : null;
    
    const result = await pool.query(
      `UPDATE contacts 
       SET contact_callsign = $1, frequency = $2, mode = $3, class = $4, section = $5,
           contact_grid = COALESCE($6, contact_grid),
           contact_lat = COALESCE($7, contact_lat),
           contact_lon = COALESCE($8, contact_lon),
           timestamp = COALESCE($9, timestamp),
           operator_callsign = COALESCE($10, operator_callsign)
       WHERE id = $11
       RETURNING *`,
      [
        contactCallsign.toUpperCase(),
        frequency,
        mode.toUpperCase(),
        qsoClass.toUpperCase(),
        section.toUpperCase(),
        contactGrid,
        contactLat,
        contactLon,
        timestamp,
        operator,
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

app.delete('/api/admin/contacts/all', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM contacts RETURNING id');
    const deletedCount = result.rowCount;
    
    io.emit('allContactsDeleted');
    res.json({ success: true, deletedCount });
  } catch (err) {
    console.error('Error deleting all contacts:', err);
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

app.get('/api/admin/export', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM contacts ORDER BY timestamp ASC');
    const settings = await pool.query('SELECT key, value FROM settings');
    const settingsObj = {};
    settings.rows.forEach(row => { settingsObj[row.key] = row.value; });
    
    const adifContent = adifService.generateAdif(result.rows, settingsObj);
    const contestSuffix = settingsObj.event_type === 'ARFD' ? 'arfd' : 'wfd';
    const dateStr = new Date().toISOString().split('T')[0];

    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', `attachment; filename="aurora_export_${contestSuffix}_${dateStr}.adi"`);
    res.send(adifContent);
  } catch (err) {
    console.error('Error exporting ADIF:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/admin/backup', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM contacts ORDER BY timestamp ASC');
    const adifContent = adifService.generateAdif(result.rows);
    const backup = await adifService.saveBackup(adifContent);
    
    console.log(`Backup created: ${backup.filename} (${result.rows.length} contacts)`);
    res.json({ 
      success: true, 
      filename: backup.filename,
      contactCount: result.rows.length
    });
  } catch (err) {
    console.error('Error creating backup:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/admin/backups', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const backups = await adifService.listBackups();
    res.json(backups);
  } catch (err) {
    console.error('Error listing backups:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/admin/import', authenticateToken, requireAdmin, async (req, res) => {
  const { adifContent, replaceAll, contestType } = req.body;

  if (!adifContent) {
    return res.status(400).json({ error: 'ADIF content required' });
  }

  // contestType must be provided by the client (either detected or user-chosen)
  if (!contestType || !['WFD', 'ARFD'].includes(contestType)) {
    return res.status(400).json({ error: 'contestType must be WFD or ARFD' });
  }

  // Fetch club callsign from settings to use as fallback for station/operator
  let clubCallsign = 'UNKNOWN';
  try {
    const settingsRes = await pool.query(`SELECT value FROM settings WHERE key = 'club_callsign'`);
    if (settingsRes.rows[0]?.value) clubCallsign = settingsRes.rows[0].value;
  } catch (_) { /* fallback stays UNKNOWN */ }

  try {
    const { contacts } = adifService.parseAdif(adifContent, contestType);

    if (contacts.length === 0) {
      return res.status(400).json({ error: 'No valid contacts found in ADIF file' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      if (replaceAll) {
        // Only delete contacts belonging to the same contest type being imported
        await client.query('DELETE FROM contacts WHERE contest_type = $1', [contestType]);
        console.log(`Cleared existing ${contestType} contacts for import`);
      }

      let imported = 0;
      for (const contact of contacts) {
        await client.query(
          `INSERT INTO contacts
           (station_callsign, operator_callsign, contact_callsign, frequency, mode, class, section,
            contest_type, contact_grid, contact_lat, contact_lon, contact_city, contact_state, timestamp)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            contact.station_callsign || clubCallsign,
            contact.operator_callsign || clubCallsign,
            contact.contact_callsign,
            contact.frequency,
            contact.mode,
            contact.class,
            contact.section,
            contestType,
            contact.contact_grid,
            contact.contact_lat,
            contact.contact_lon,
            contact.contact_city,
            contact.contact_state,
            contact.timestamp
          ]
        );
        imported++;
      }

      await client.query('COMMIT');
      console.log(`Imported ${imported} ${contestType} contacts from ADIF`);
      io.emit('contactsImported', { count: imported });
      res.json({ success: true, imported });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Error importing ADIF, rolled back:', err);
      res.status(500).json({ error: 'Import failed and was rolled back — no changes were made' });
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('Error parsing ADIF:', err);
    res.status(500).json({ error: 'Failed to parse ADIF file' });
  }
});

const BACKUP_INTERVAL_MS = 2 * 60 * 60 * 1000;
let lastBackupContactCount = 0;

const runAutoBackup = async () => {
  try {
    const result = await pool.query('SELECT COUNT(*) as count FROM contacts');
    const currentCount = parseInt(result.rows[0].count);
    
    if (currentCount === 0) {
      console.log('Auto-backup skipped: no contacts to backup');
      return;
    }
    
    if (currentCount === lastBackupContactCount) {
      console.log('Auto-backup skipped: no changes since last backup');
      return;
    }
    
    const contacts = await pool.query('SELECT * FROM contacts ORDER BY timestamp ASC');
    const settingsRows = await pool.query('SELECT key, value FROM settings');
    const settingsObj = {};
    settingsRows.rows.forEach(row => { settingsObj[row.key] = row.value; });
    const adifContent = adifService.generateAdif(contacts.rows, settingsObj);
    const backup = await adifService.saveBackup(adifContent);
    
    lastBackupContactCount = currentCount;
    console.log(`Auto-backup completed: ${backup.filename} (${currentCount} contacts)`);
  } catch (err) {
    console.error('Auto-backup failed:', err);
  }
};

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
  
  setInterval(runAutoBackup, BACKUP_INTERVAL_MS);
  console.log(`Auto-backup scheduled every ${BACKUP_INTERVAL_MS / 1000 / 60} minutes`);
});

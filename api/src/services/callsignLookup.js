const axios = require('axios');

const CACHE_DURATION_DAYS = 30;

async function lookup(pool, callsign) {
  const cached = await pool.query(
    `SELECT * FROM callsign_cache 
     WHERE callsign = $1 
     AND cached_at > NOW() - INTERVAL '${CACHE_DURATION_DAYS} days'`,
    [callsign]
  );
  
  if (cached.rows.length > 0) {
    console.log(`Cache hit for ${callsign}`);
    return cached.rows[0];
  }
  
  let lookupData = await fetchFromHamQTH(callsign);
  
  if (!lookupData) {
    lookupData = await fetchFromCallook(callsign);
  }
  
  if (lookupData) {
    await pool.query(
      `INSERT INTO callsign_cache (callsign, name, grid_square, latitude, longitude, city, state, country, cached_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (callsign) DO UPDATE SET
         name = $2, grid_square = $3, latitude = $4, longitude = $5,
         city = $6, state = $7, country = $8, cached_at = NOW()`,
      [
        callsign,
        lookupData.name,
        lookupData.grid,
        lookupData.latitude,
        lookupData.longitude,
        lookupData.city,
        lookupData.state,
        lookupData.country
      ]
    );
    
    return {
      callsign,
      name: lookupData.name,
      grid_square: lookupData.grid,
      latitude: lookupData.latitude,
      longitude: lookupData.longitude,
      city: lookupData.city,
      state: lookupData.state,
      country: lookupData.country
    };
  }
  
  return null;
}

let sessionId = null;
let sessionExpiry = null;

async function getHamQTHSession() {
  const user = process.env.HAMQTH_USER;
  const pass = process.env.HAMQTH_PASS;
  
  if (!user || !pass) {
    return null;
  }
  
  if (sessionId && sessionExpiry && Date.now() < sessionExpiry) {
    return sessionId;
  }
  
  try {
    const response = await axios.get(
      `https://www.hamqth.com/xml.php?u=${encodeURIComponent(user)}&p=${encodeURIComponent(pass)}`
    );
    
    const sessionMatch = response.data.match(/<session_id>([^<]+)<\/session_id>/);
    if (sessionMatch) {
      sessionId = sessionMatch[1];
      sessionExpiry = Date.now() + (55 * 60 * 1000);
      return sessionId;
    }
  } catch (err) {
    console.error('HamQTH session error:', err.message);
  }
  
  return null;
}

async function fetchFromHamQTH(callsign) {
  const session = await getHamQTHSession();
  
  if (!session) {
    return null;
  }
  
  try {
    const response = await axios.get(
      `https://www.hamqth.com/xml.php?id=${session}&callsign=${encodeURIComponent(callsign)}&prg=Aurora`
    );
    
    const data = response.data;
    
    const getValue = (tag) => {
      const match = data.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
      return match ? match[1] : null;
    };
    
    const lat = getValue('latitude');
    const lon = getValue('longitude');
    
    return {
      name: getValue('nick') || getValue('adr_name'),
      grid: getValue('grid'),
      latitude: lat ? parseFloat(lat) : null,
      longitude: lon ? parseFloat(lon) : null,
      city: getValue('adr_city'),
      state: getValue('us_state'),
      country: getValue('country')
    };
  } catch (err) {
    console.error('HamQTH lookup error:', err.message);
    return null;
  }
}

async function fetchFromCallook(callsign) {
  try {
    const response = await axios.get(
      `https://callook.info/${encodeURIComponent(callsign)}/json`,
      { timeout: 5000 }
    );
    
    const data = response.data;
    
    if (data.status !== 'VALID') {
      console.log(`Callook: ${callsign} not found or invalid`);
      return null;
    }
    
    console.log(`Callook: Found ${callsign}`);
    
    return {
      name: data.name || null,
      grid: data.location?.gridsquare || null,
      latitude: data.location?.latitude ? parseFloat(data.location.latitude) : null,
      longitude: data.location?.longitude ? parseFloat(data.location.longitude) : null,
      city: data.address?.line2?.split(',')[0]?.trim() || null,
      state: data.address?.line2?.split(',')[1]?.trim()?.split(' ')[0] || null,
      country: 'United States'
    };
  } catch (err) {
    console.error('Callook lookup error:', err.message);
    return null;
  }
}

module.exports = { lookup };

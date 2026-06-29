const fs = require('fs').promises;
const path = require('path');

const BACKUP_DIR = process.env.BACKUP_DIR || '/app/backups';

const formatAdifField = (field, value) => {
  if (value === null || value === undefined || value === '') return '';
  const strValue = String(value);
  return `<${field}:${strValue.length}>${strValue}`;
};

const formatAdifDate = (date) => {
  const d = new Date(date);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
};

const formatAdifTime = (date) => {
  const d = new Date(date);
  const hours = String(d.getUTCHours()).padStart(2, '0');
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  const seconds = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hours}${minutes}${seconds}`;
};

const frequencyToBand = (freqMhz) => {
  const freq = parseFloat(freqMhz);
  if (isNaN(freq)) return null;
  if (freq >= 1.8 && freq <= 2.0) return '160M';
  if (freq >= 3.5 && freq <= 4.0) return '80M';
  if (freq >= 5.3 && freq <= 5.4) return '60M';
  if (freq >= 7.0 && freq <= 7.3) return '40M';
  if (freq >= 10.1 && freq <= 10.15) return '30M';
  if (freq >= 14.0 && freq <= 14.35) return '20M';
  if (freq >= 18.068 && freq <= 18.168) return '17M';
  if (freq >= 21.0 && freq <= 21.45) return '15M';
  if (freq >= 24.89 && freq <= 24.99) return '12M';
  if (freq >= 28.0 && freq <= 29.7) return '10M';
  if (freq >= 50.0 && freq <= 54.0) return '6M';
  if (freq >= 144.0 && freq <= 148.0) return '2M';
  if (freq >= 420.0 && freq <= 450.0) return '70CM';
  return null;
};

const CONTEST_ID_MAP = {
  'WFD':  'WINTER-FIELD-DAY',
  'ARFD': 'ARRL-FIELD-DAY'
};

// Reverse map: ADIF CONTEST_ID values -> our contest type codes
const CONTEST_ID_TO_TYPE = {
  'WINTER-FIELD-DAY': 'WFD',
  'WFD':              'WFD',
  'ARRL-FIELD-DAY':   'ARFD',
  'ARRL-FD':          'ARFD',
  'FD':               'ARFD',
  'FIELD-DAY':        'ARFD',
};

const detectContestType = (contestId) => {
  if (!contestId) return null;
  return CONTEST_ID_TO_TYPE[contestId.toUpperCase().trim()] || null;
};

const contactToAdif = (contact) => {
  const fields = [];
  
  fields.push(formatAdifField('CALL', contact.contact_callsign));
  fields.push(formatAdifField('QSO_DATE', formatAdifDate(contact.timestamp)));
  fields.push(formatAdifField('TIME_ON', formatAdifTime(contact.timestamp)));
  fields.push(formatAdifField('FREQ', contact.frequency));
  const band = frequencyToBand(contact.frequency);
  if (band) {
    fields.push(formatAdifField('BAND', band));
  }
  fields.push(formatAdifField('MODE', contact.mode));
  fields.push(formatAdifField('STATION_CALLSIGN', contact.station_callsign));
  fields.push(formatAdifField('OPERATOR', contact.operator_callsign));
  fields.push(formatAdifField('ARRL_SECT', contact.section));
  fields.push(formatAdifField('CLASS', contact.class));

  const contestId = CONTEST_ID_MAP[contact.contest_type] || CONTEST_ID_MAP['WFD'];
  fields.push(formatAdifField('CONTEST_ID', contestId));
  
  if (contact.contact_grid) {
    fields.push(formatAdifField('GRIDSQUARE', contact.contact_grid));
  }
  if (contact.contact_lat) {
    fields.push(formatAdifField('LAT', contact.contact_lat));
  }
  if (contact.contact_lon) {
    fields.push(formatAdifField('LON', contact.contact_lon));
  }
  if (contact.contact_city) {
    fields.push(formatAdifField('QTH', contact.contact_city));
  }
  if (contact.contact_state) {
    fields.push(formatAdifField('STATE', contact.contact_state));
  }
  
  fields.push('<EOR>');
  
  return fields.filter(f => f).join(' ');
};

const generateAdif = (contacts, settings = {}) => {
  const eventType = settings.event_type || 'WFD';
  const contestId = CONTEST_ID_MAP[eventType] || CONTEST_ID_MAP['WFD'];
  const contestLabel = eventType === 'ARFD' ? 'ARRL Field Day' : 'Winter Field Day';

  // Filter to only the active contest's contacts
  const filtered = contacts.filter(c => {
    const ct = c.contest_type || (/^\d+[ABCDEF]$/.test(c.class) ? 'ARFD' : 'WFD');
    return ct === eventType;
  });

  const header = [
    `ADIF Export from Aurora Field Day Logger — ${contestLabel}`,
    `Contest: ${contestId}`,
    `Generated: ${new Date().toISOString()}`,
    `Contacts: ${filtered.length}`,
    formatAdifField('ADIF_VER', '3.1.4'),
    formatAdifField('PROGRAMID', 'Aurora'),
    formatAdifField('PROGRAMVERSION', '1.0.0'),
    '<EOH>'
  ].join('\n');
  
  const records = filtered.map(contactToAdif).join('\n');
  
  return `${header}\n\n${records}\n`;
};

const parseAdifField = (record, fieldName) => {
  const regex = new RegExp(`<${fieldName}:(\\d+)>([^<]*)`, 'i');
  const match = record.match(regex);
  if (match) {
    const length = parseInt(match[1]);
    return match[2].substring(0, length).trim();
  }
  return null;
};

const parseAdifDate = (dateStr, timeStr) => {
  if (!dateStr) return new Date();
  
  const year = dateStr.substring(0, 4);
  const month = dateStr.substring(4, 6);
  const day = dateStr.substring(6, 8);
  
  let hours = '00', minutes = '00', seconds = '00';
  if (timeStr) {
    hours = timeStr.substring(0, 2) || '00';
    minutes = timeStr.substring(2, 4) || '00';
    seconds = timeStr.substring(4, 6) || '00';
  }
  
  return new Date(`${year}-${month}-${day}T${hours}:${minutes}:${seconds}Z`);
};

const parseAdif = (adifContent, overrideContestType = null) => {
  const contacts = [];
  const contestTypesFound = new Set();

  const headerEnd = adifContent.toUpperCase().indexOf('<EOH>');
  const recordsSection = headerEnd >= 0
    ? adifContent.substring(headerEnd + 5)
    : adifContent;

  // Also check header-level CONTEST_ID
  const headerSection = headerEnd >= 0 ? adifContent.substring(0, headerEnd) : '';
  const headerContestId = parseAdifField(headerSection, 'CONTEST_ID');
  const headerContestType = detectContestType(headerContestId);

  const records = recordsSection.split(/<EOR>/i).filter(r => r.trim());

  for (const record of records) {
    const callsign = parseAdifField(record, 'CALL');
    if (!callsign) continue;

    const qsoDate = parseAdifField(record, 'QSO_DATE');
    const timeOn = parseAdifField(record, 'TIME_ON');

    // Determine contest type: override > per-record > header > null (ambiguous)
    const recordContestId = parseAdifField(record, 'CONTEST_ID');
    const recordContestType = detectContestType(recordContestId);
    const contestType = overrideContestType || recordContestType || headerContestType;

    if (contestType) contestTypesFound.add(contestType);

    const latRaw = parseAdifField(record, 'LAT');
    const lonRaw = parseAdifField(record, 'LON');

    contacts.push({
      contact_callsign: callsign.toUpperCase(),
      timestamp: parseAdifDate(qsoDate, timeOn),
      frequency: parseAdifField(record, 'FREQ') || '0',
      mode: (parseAdifField(record, 'MODE') || 'SSB').toUpperCase(),
      station_callsign: parseAdifField(record, 'STATION_CALLSIGN') || parseAdifField(record, 'OPERATOR') || null,
      operator_callsign: parseAdifField(record, 'OPERATOR') || parseAdifField(record, 'STATION_CALLSIGN') || null,
      section: (parseAdifField(record, 'ARRL_SECT') || parseAdifField(record, 'VE_PROV') || 'DX').toUpperCase(),
      class: (parseAdifField(record, 'CLASS') || '1D').toUpperCase(),
      contact_grid: parseAdifField(record, 'GRIDSQUARE'),
      contact_lat: latRaw ? parseFloat(latRaw) : null,
      contact_lon: lonRaw ? parseFloat(lonRaw) : null,
      contact_city: parseAdifField(record, 'QTH'),
      contact_state: parseAdifField(record, 'STATE'),
      contest_type: contestType  // may be null if ambiguous and no override
    });
  }

  // Ambiguous if no contest type could be determined from the file at all
  const ambiguous = !overrideContestType && contestTypesFound.size === 0;

  return { contacts, ambiguous, contestTypesFound: [...contestTypesFound] };
};

const ensureBackupDir = async () => {
  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
};

const saveBackup = async (adifContent) => {
  await ensureBackupDir();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `aurora_backup_${timestamp}.adi`;
  const filepath = path.join(BACKUP_DIR, filename);
  await fs.writeFile(filepath, adifContent);
  return { filename, filepath };
};

const listBackups = async () => {
  await ensureBackupDir();
  const files = await fs.readdir(BACKUP_DIR);
  const backups = [];
  
  for (const file of files) {
    if (file.endsWith('.adi')) {
      const filepath = path.join(BACKUP_DIR, file);
      const stats = await fs.stat(filepath);
      backups.push({
        filename: file,
        size: stats.size,
        created: stats.mtime
      });
    }
  }
  
  return backups.sort((a, b) => b.created - a.created);
};

const getBackupContent = async (filename) => {
  const filepath = path.join(BACKUP_DIR, filename);
  return await fs.readFile(filepath, 'utf8');
};

module.exports = {
  generateAdif,
  parseAdif,
  saveBackup,
  listBackups,
  getBackupContent
};

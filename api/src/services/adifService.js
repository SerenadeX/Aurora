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

const contactToAdif = (contact) => {
  const fields = [];
  
  fields.push(formatAdifField('CALL', contact.contact_callsign));
  fields.push(formatAdifField('QSO_DATE', formatAdifDate(contact.timestamp)));
  fields.push(formatAdifField('TIME_ON', formatAdifTime(contact.timestamp)));
  fields.push(formatAdifField('FREQ', contact.frequency));
  fields.push(formatAdifField('MODE', contact.mode));
  fields.push(formatAdifField('STATION_CALLSIGN', contact.station_callsign));
  fields.push(formatAdifField('OPERATOR', contact.operator_callsign));
  fields.push(formatAdifField('ARRL_SECT', contact.section));
  fields.push(formatAdifField('CLASS', contact.class));
  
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
  const header = [
    'ADIF Export from Aurora Field Day Logger',
    `Generated: ${new Date().toISOString()}`,
    formatAdifField('ADIF_VER', '3.1.4'),
    formatAdifField('PROGRAMID', 'Aurora'),
    formatAdifField('PROGRAMVERSION', '1.0.0'),
    '<EOH>'
  ].join('\n');
  
  const records = contacts.map(contactToAdif).join('\n');
  
  return `${header}\n\n${records}\n`;
};

const parseAdifField = (record, fieldName) => {
  const regex = new RegExp(`<${fieldName}:(\\d+)>([^<]*)`, 'i');
  const match = record.match(regex);
  if (match) {
    const length = parseInt(match[1]);
    return match[2].substring(0, length);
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

const parseAdif = (adifContent) => {
  const contacts = [];
  
  const headerEnd = adifContent.toUpperCase().indexOf('<EOH>');
  const recordsSection = headerEnd >= 0 
    ? adifContent.substring(headerEnd + 5) 
    : adifContent;
  
  const records = recordsSection.split(/<EOR>/i).filter(r => r.trim());
  
  for (const record of records) {
    const callsign = parseAdifField(record, 'CALL');
    if (!callsign) continue;
    
    const qsoDate = parseAdifField(record, 'QSO_DATE');
    const timeOn = parseAdifField(record, 'TIME_ON');
    
    contacts.push({
      contact_callsign: callsign.toUpperCase(),
      timestamp: parseAdifDate(qsoDate, timeOn),
      frequency: parseAdifField(record, 'FREQ') || '0',
      mode: (parseAdifField(record, 'MODE') || 'SSB').toUpperCase(),
      station_callsign: parseAdifField(record, 'STATION_CALLSIGN') || parseAdifField(record, 'OPERATOR') || 'UNKNOWN',
      operator_callsign: parseAdifField(record, 'OPERATOR') || parseAdifField(record, 'STATION_CALLSIGN') || 'UNKNOWN',
      section: (parseAdifField(record, 'ARRL_SECT') || parseAdifField(record, 'VE_PROV') || 'DX').toUpperCase(),
      class: (parseAdifField(record, 'CLASS') || '1D').toUpperCase(),
      contact_grid: parseAdifField(record, 'GRIDSQUARE'),
      contact_lat: parseAdifField(record, 'LAT') ? parseFloat(parseAdifField(record, 'LAT')) : null,
      contact_lon: parseAdifField(record, 'LON') ? parseFloat(parseAdifField(record, 'LON')) : null,
      contact_city: parseAdifField(record, 'QTH'),
      contact_state: parseAdifField(record, 'STATE')
    });
  }
  
  return contacts;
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

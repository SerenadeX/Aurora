import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import ContactMap from './ContactMap';

const MODES = ['SSB', 'CW', 'FM', 'AM', 'RTTY', 'FT8', 'FT4', 'PSK31', 'JS8'];
const BANDS = [
  { label: '160m', freq: 1.900 },
  { label: '80m', freq: 3.900 },
  { label: '40m', freq: 7.200 },
  { label: '20m', freq: 14.250 },
  { label: '15m', freq: 21.300 },
  { label: '10m', freq: 28.400 },
  { label: '6m', freq: 50.150 },
  { label: '2m', freq: 146.520 },
  { label: '70cm', freq: 446.000 },
];

function Dashboard({ token, user, socket, apiUrl }) {
  const [contacts, setContacts] = useState([]);
  const [stats, setStats] = useState({ total_contacts: 0, unique_callsigns: 0, unique_sections: 0, modes_used: 0 });
  const [sectionCounts, setSectionCounts] = useState({});
  const [newContactId, setNewContactId] = useState(null);
  
  const [form, setForm] = useState({
    contactCallsign: '',
    frequency: '',
    mode: 'SSB',
    class: '',
    section: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [lookupInfo, setLookupInfo] = useState(null);
  
  const callsignInputRef = useRef(null);
  const lookupTimeoutRef = useRef(null);

  const fetchContacts = useCallback(async () => {
    try {
      const response = await axios.get(`${apiUrl}/api/contacts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setContacts(response.data);
    } catch (err) {
      console.error('Error fetching contacts:', err);
    }
  }, [apiUrl, token]);

  const fetchStats = useCallback(async () => {
    try {
      const response = await axios.get(`${apiUrl}/api/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setStats(response.data);
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  }, [apiUrl, token]);

  const fetchSectionCounts = useCallback(async () => {
    try {
      const response = await axios.get(`${apiUrl}/api/sections`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSectionCounts(response.data);
    } catch (err) {
      console.error('Error fetching section counts:', err);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    fetchContacts();
    fetchStats();
    fetchSectionCounts();
  }, [fetchContacts, fetchStats, fetchSectionCounts]);

  useEffect(() => {
    if (socket) {
      socket.on('newContact', (contact) => {
        setContacts(prev => [contact, ...prev]);
        setNewContactId(contact.id);
        setTimeout(() => setNewContactId(null), 1000);
        fetchStats();
        fetchSectionCounts();
      });

      return () => {
        socket.off('newContact');
      };
    }
  }, [socket, fetchStats, fetchSectionCounts]);

  const lookupCallsign = useCallback(async (callsign) => {
    if (callsign.length < 3) {
      setLookupInfo(null);
      return;
    }

    try {
      const response = await axios.get(`${apiUrl}/api/callsign/${callsign}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setLookupInfo(response.data);
    } catch (err) {
      setLookupInfo(null);
    }
  }, [apiUrl, token]);

  const handleCallsignChange = (value) => {
    const upper = value.toUpperCase();
    setForm(prev => ({ ...prev, contactCallsign: upper }));
    
    if (lookupTimeoutRef.current) {
      clearTimeout(lookupTimeoutRef.current);
    }
    
    lookupTimeoutRef.current = setTimeout(() => {
      lookupCallsign(upper);
    }, 500);
  };

  const handleBandSelect = (freq) => {
    setForm(prev => ({ ...prev, frequency: freq.toString() }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await axios.post(`${apiUrl}/api/contacts`, form, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      setForm({
        contactCallsign: '',
        frequency: form.frequency,
        mode: form.mode,
        class: '',
        section: ''
      });
      setLookupInfo(null);
      callsignInputRef.current?.focus();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to log contact');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTime = (timestamp) => {
    return new Date(timestamp).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  };

  return (
    <main className="main-content">
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value">{stats.total_contacts}</div>
          <div className="stat-label">Total QSOs</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{stats.unique_callsigns}</div>
          <div className="stat-label">Unique Calls</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{stats.unique_sections}</div>
          <div className="stat-label">Sections</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{stats.modes_used}</div>
          <div className="stat-label">Modes</div>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title">Log Contact</h2>
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-group">
              <label>Callsign</label>
              <input
                ref={callsignInputRef}
                type="text"
                value={form.contactCallsign}
                onChange={(e) => handleCallsignChange(e.target.value)}
                placeholder="W1AW"
                autoComplete="off"
                autoCapitalize="characters"
              />
              {lookupInfo && (
                <small style={{ color: 'var(--accent-aurora)', fontSize: '0.75rem' }}>
                  {lookupInfo.name} • {lookupInfo.grid_square || lookupInfo.state || lookupInfo.country}
                </small>
              )}
            </div>
            
            <div className="form-group">
              <label>Frequency (MHz)</label>
              <input
                type="number"
                step="0.001"
                value={form.frequency}
                onChange={(e) => setForm(prev => ({ ...prev, frequency: e.target.value }))}
                placeholder="14.250"
              />
            </div>
            
            <div className="form-group">
              <label>Mode</label>
              <select
                value={form.mode}
                onChange={(e) => setForm(prev => ({ ...prev, mode: e.target.value }))}
              >
                {MODES.map(mode => (
                  <option key={mode} value={mode}>{mode}</option>
                ))}
              </select>
            </div>
            
            <div className="form-group">
              <label>Class</label>
              <input
                type="text"
                value={form.class}
                onChange={(e) => setForm(prev => ({ ...prev, class: e.target.value.toUpperCase() }))}
                placeholder="1O"
                maxLength="4"
              />
            </div>
            
            <div className="form-group">
              <label>Section</label>
              <input
                type="text"
                value={form.section}
                onChange={(e) => setForm(prev => ({ ...prev, section: e.target.value.toUpperCase() }))}
                placeholder="CO"
                maxLength="4"
              />
            </div>
            
            <div className="form-group" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn" disabled={submitting}>
                {submitting ? 'Logging...' : 'Log QSO'}
              </button>
            </div>
          </div>
          
          <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {BANDS.map(band => (
              <button
                key={band.label}
                type="button"
                className={`btn btn-small ${parseFloat(form.frequency) === band.freq ? '' : 'btn-secondary'}`}
                onClick={() => handleBandSelect(band.freq)}
              >
                {band.label}
              </button>
            ))}
          </div>
          
          {error && <div className="error-message" style={{ marginTop: '1rem' }}>{error}</div>}
        </form>
      </div>

      <div className="card">
        <h2 className="card-title">Contact Map</h2>
        <div className="map-container">
          <ContactMap sectionCounts={sectionCounts} />
        </div>
      </div>

      <div className="card">
        <h2 className="card-title">Recent Contacts</h2>
        <div className="table-scroll">
          <table className="contacts-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Callsign</th>
                <th>Freq</th>
                <th>Mode</th>
                <th>Class</th>
                <th>Section</th>
                <th>Op</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map(contact => (
                <tr 
                  key={contact.id}
                  className={contact.id === newContactId ? 'new-contact-flash' : ''}
                >
                  <td>{formatTime(contact.timestamp)}</td>
                  <td><strong>{contact.contact_callsign}</strong></td>
                  <td>{parseFloat(contact.frequency).toFixed(3)}</td>
                  <td>{contact.mode}</td>
                  <td>{contact.class}</td>
                  <td>{contact.section}</td>
                  <td>{contact.operator_callsign}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}

export default Dashboard;

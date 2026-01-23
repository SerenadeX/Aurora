import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import EventSettings from './EventSettings';

function Admin({ token, apiUrl }) {
  const [whitelist, setWhitelist] = useState([]);
  const [newCallsign, setNewCallsign] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchWhitelist = useCallback(async () => {
    try {
      const response = await axios.get(`${apiUrl}/api/admin/whitelist`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setWhitelist(response.data);
    } catch (err) {
      console.error('Error fetching whitelist:', err);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    fetchWhitelist();
  }, [fetchWhitelist]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await axios.post(`${apiUrl}/api/admin/whitelist`, {
        callsign: newCallsign,
        isAdmin
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      setSuccess(`Added ${newCallsign.toUpperCase()} to whitelist`);
      setNewCallsign('');
      setIsAdmin(false);
      fetchWhitelist();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add callsign');
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (callsign) => {
    if (!window.confirm(`Remove ${callsign} from whitelist?`)) return;

    try {
      await axios.delete(`${apiUrl}/api/admin/whitelist/${callsign}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchWhitelist();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to remove callsign');
    }
  };

  return (
    <main className="main-content">
      <div className="card">
        <h2 className="card-title">Add to Whitelist</h2>
        <form onSubmit={handleAdd}>
          <div className="form-grid">
            <div className="form-group">
              <label>Callsign</label>
              <input
                type="text"
                value={newCallsign}
                onChange={(e) => setNewCallsign(e.target.value.toUpperCase())}
                placeholder="W1AW"
                autoComplete="off"
              />
            </div>
            
            <div className="form-group">
              <label>&nbsp;</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={isAdmin}
                  onChange={(e) => setIsAdmin(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                Admin privileges
              </label>
            </div>
            
            <div className="form-group" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn" disabled={loading || !newCallsign.trim()}>
                {loading ? 'Adding...' : 'Add Callsign'}
              </button>
            </div>
          </div>
          
          {error && <div className="error-message" style={{ marginTop: '1rem' }}>{error}</div>}
          {success && <div className="success-message" style={{ marginTop: '1rem' }}>{success}</div>}
        </form>
      </div>

      <div className="card">
        <h2 className="card-title">Whitelisted Callsigns ({whitelist.length})</h2>
        <div>
          {whitelist.map(item => (
            <div key={item.callsign} className="whitelist-item">
              <div>
                <span className="whitelist-callsign">{item.callsign}</span>
                {item.is_admin && <span className="admin-badge">ADMIN</span>}
              </div>
              <button
                className="btn btn-danger btn-small"
                onClick={() => handleRemove(item.callsign)}
              >
                Remove
              </button>
            </div>
          ))}
          
          {whitelist.length === 0 && (
            <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
              No callsigns in whitelist
            </p>
          )}
        </div>
        
        <EventSettings token={token} apiUrl={apiUrl} />
      </div>
    </main>
  );
}

export default Admin;

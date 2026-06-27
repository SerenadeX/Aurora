import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import LogList from './LogList';

function LogView({ token, socket, apiUrl, user, eventType = 'WFD' }) {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchContacts = useCallback(async () => {
    try {
      const response = await axios.get(`${apiUrl}/api/contacts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setContacts(response.data);
      setLoading(false);
    } catch (err) {
      console.error('Error fetching contacts:', err);
      setLoading(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  useEffect(() => {
    if (socket) {
      const handleNewContact = (contact) => {
        setContacts(prev => [contact, ...prev]);
      };

      const handleContactUpdated = (contact) => {
        setContacts(prev => prev.map(c => c.id === contact.id ? contact : c));
      };

      const handleContactDeleted = ({ id }) => {
        setContacts(prev => prev.filter(c => c.id !== id));
      };

      socket.on('newContact', handleNewContact);
      socket.on('contactUpdated', handleContactUpdated);
      socket.on('contactDeleted', handleContactDeleted);

      return () => {
        socket.off('newContact', handleNewContact);
        socket.off('contactUpdated', handleContactUpdated);
        socket.off('contactDeleted', handleContactDeleted);
      };
    }
  }, [socket]);

  const handleEdit = async (id, formData) => {
    try {
      await axios.put(`${apiUrl}/api/contacts/${id}`, formData, {
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (err) {
      console.error('Error updating contact:', err);
      throw err;
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this contact?')) return;
    
    try {
      await axios.delete(`${apiUrl}/api/contacts/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (err) {
      console.error('Error deleting contact:', err);
    }
  };

  if (loading) {
    return (
      <main className="main-content">
        <div className="card">
          <p style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>Loading contacts...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="main-content" style={{ maxWidth: '1600px' }}>
      <div className="card">
        <h2 className="card-title">Full Log ({contacts.length} contacts)</h2>
        <LogList 
          contacts={contacts}
          onEdit={handleEdit}
          onDelete={handleDelete}
          token={token}
          apiUrl={apiUrl}
          user={user}
          eventType={eventType}
        />
      </div>
    </main>
  );
}

export default LogView;

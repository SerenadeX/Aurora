import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import ContactMap from './ContactMap';

function MapView({ token, socket, apiUrl }) {
  const [contacts, setContacts] = useState([]);
  const [sectionCounts, setSectionCounts] = useState({});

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
    fetchSectionCounts();
  }, [fetchContacts, fetchSectionCounts]);

  useEffect(() => {
    if (socket) {
      const handleNewContact = (contact) => {
        setContacts(prev => [contact, ...prev]);
        fetchSectionCounts();
      };

      const handleContactUpdated = (contact) => {
        setContacts(prev => prev.map(c => c.id === contact.id ? contact : c));
        fetchSectionCounts();
      };

      const handleContactDeleted = ({ id }) => {
        setContacts(prev => prev.filter(c => c.id !== id));
        fetchSectionCounts();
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
  }, [socket, fetchSectionCounts]);

  const contactMarkers = contacts
    .filter(c => c.contact_lat && c.contact_lon)
    .map(c => ({
      callsign: c.contact_callsign,
      lat: parseFloat(c.contact_lat),
      lon: parseFloat(c.contact_lon),
      grid: c.contact_grid,
      city: c.contact_city,
      state: c.contact_state
    }));

  const latestContacts = contacts.slice(0, 10);

  const formatTime = (timestamp) => {
    return new Date(timestamp).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  };

  return (
    <div className="map-view">
      <div className="map-fullscreen">
        <ContactMap sectionCounts={sectionCounts} contactMarkers={contactMarkers} />
      </div>
      
      <div className="map-overlay">
        <h3 className="map-overlay-title">Latest Contacts</h3>
        <div className="map-overlay-list">
          {latestContacts.map(contact => (
            <div key={contact.id} className="map-overlay-contact">
              <span className="overlay-callsign">{contact.contact_callsign}</span>
              <span className="overlay-exchange">{contact.class} {contact.section}</span>
              <span className="overlay-time">{formatTime(contact.timestamp)}</span>
            </div>
          ))}
          {latestContacts.length === 0 && (
            <div className="map-overlay-empty">No contacts yet</div>
          )}
        </div>
      </div>
    </div>
  );
}

export default MapView;

import React, { useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import Admin from './components/Admin';
import MapView from './components/MapView';

const API_PORT = process.env.REACT_APP_API_PORT || '30017';
const API_URL = process.env.REACT_APP_API_URL || `http://${window.location.hostname}:${API_PORT}`;

function App() {
  const [token, setToken] = useState(localStorage.getItem('aurora_token'));
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('aurora_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [socket, setSocket] = useState(null);
  const [view, setView] = useState('dashboard');
  const [showObjectives, setShowObjectives] = useState(false);

  useEffect(() => {
    if (!token) return;
    
    let isMounted = true;
    const newSocket = io(API_URL, {
      auth: { token },
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      timeout: 20000
    });
    
    newSocket.on('connect', () => {
      if (isMounted) {
        console.log('Socket connected:', newSocket.id);
      }
    });
    
    newSocket.on('disconnect', (reason) => {
      if (isMounted) {
        console.log('Socket disconnected:', reason);
      }
    });
    
    newSocket.on('connect_error', (err) => {
      if (isMounted) {
        console.log('Socket connection error:', err.message);
      }
    });
    
    if (isMounted) {
      setSocket(newSocket);
    }

    return () => {
      isMounted = false;
      newSocket.close();
    };
  }, [token]);

  const handleLogin = useCallback((authData) => {
    setToken(authData.token);
    setUser({ callsign: authData.callsign, isAdmin: authData.isAdmin });
    localStorage.setItem('aurora_token', authData.token);
    localStorage.setItem('aurora_user', JSON.stringify({
      callsign: authData.callsign,
      isAdmin: authData.isAdmin
    }));
  }, []);

  const handleLogout = useCallback(() => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('aurora_token');
    localStorage.removeItem('aurora_user');
    if (socket) {
      socket.close();
      setSocket(null);
    }
  }, [socket]);

  if (!token || !user) {
    return <Login onLogin={handleLogin} apiUrl={API_URL} />;
  }

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo">Aurora</div>
        <div className="user-info">
          <button
            className={`header-btn ${view === 'dashboard' ? 'active' : ''}`}
            onClick={() => setView('dashboard')}
          >
            Logger
          </button>
          <button
            className={`header-btn ${view === 'map' ? 'active' : ''}`}
            onClick={() => setView('map')}
          >
            Map
          </button>
          {user.isAdmin && (
            <button
              className={`header-btn ${view === 'admin' ? 'active' : ''}`}
              onClick={() => setView('admin')}
            >
              Admin
            </button>
          )}
          <button 
            className="header-btn"
            onClick={() => setShowObjectives(true)}
          >
            Objectives
          </button>
          <span className="callsign-badge">{user.callsign}</span>
          <button className="header-btn" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>

      {view === 'dashboard' && (
        <Dashboard 
          token={token} 
          user={user} 
          socket={socket} 
          apiUrl={API_URL}
          showObjectives={showObjectives}
          onCloseObjectives={() => setShowObjectives(false)}
        />
      )}
      {view === 'map' && (
        <MapView token={token} socket={socket} apiUrl={API_URL} />
      )}
      {view === 'admin' && (
        <Admin token={token} apiUrl={API_URL} />
      )}
    </div>
  );
}

export default App;

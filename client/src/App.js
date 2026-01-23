import React, { useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import Admin from './components/Admin';

const API_URL = process.env.REACT_APP_API_URL || `http://${window.location.hostname}:3001`;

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
    if (token) {
      const newSocket = io(API_URL, {
        auth: { token }
      });
      setSocket(newSocket);

      return () => {
        newSocket.close();
      };
    }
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
          {user.isAdmin && (
            <div className="tabs">
              <button
                className={`tab ${view === 'dashboard' ? 'active' : ''}`}
                onClick={() => setView('dashboard')}
              >
                Logger
              </button>
              <button
                className={`tab ${view === 'admin' ? 'active' : ''}`}
                onClick={() => setView('admin')}
              >
                Admin
              </button>
            </div>
          )}
          <button 
            className="btn btn-secondary btn-small"
            onClick={() => setShowObjectives(true)}
          >
            Objectives
          </button>
          <span className="callsign-badge">{user.callsign}</span>
          <button className="btn btn-secondary btn-small" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>

      {view === 'dashboard' ? (
        <Dashboard 
          token={token} 
          user={user} 
          socket={socket} 
          apiUrl={API_URL}
          showObjectives={showObjectives}
          onCloseObjectives={() => setShowObjectives(false)}
        />
      ) : (
        <Admin token={token} apiUrl={API_URL} />
      )}
    </div>
  );
}

export default App;

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import { WFD_OBJECTIVES, detectObjectives, calculateObjectiveMultiplier } from '../data/wfdObjectives';

function ObjectivesTracker({ token, apiUrl, contacts, isAdmin, onUpdate }) {
  const [objectives, setObjectives] = useState({});
  const [loading, setLoading] = useState(true);

  const fetchObjectives = useCallback(async () => {
    try {
      const response = await axios.get(`${apiUrl}/api/objectives`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setObjectives(response.data);
    } catch (err) {
      console.error('Error fetching objectives:', err);
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    fetchObjectives();
  }, [fetchObjectives]);

  const autoDetected = useMemo(() => {
    return detectObjectives(contacts);
  }, [contacts]);

  const toggleObjective = async (id, currentState) => {
    if (!isAdmin) return;
    
    try {
      await axios.put(`${apiUrl}/api/objectives/${id}`, {
        completed: !currentState,
        autoDetected: autoDetected[id] || false
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      setObjectives(prev => ({
        ...prev,
        [id]: {
          ...prev[id],
          completed: !currentState
        }
      }));
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error('Error updating objective:', err);
    }
  };

  const completedCount = WFD_OBJECTIVES.filter(obj => 
    objectives[obj.id]?.completed || autoDetected[obj.id]
  ).length;

  const totalMultiplier = useMemo(() => {
    const completed = {};
    WFD_OBJECTIVES.forEach(obj => {
      completed[obj.id] = objectives[obj.id]?.completed || autoDetected[obj.id];
    });
    return calculateObjectiveMultiplier(completed);
  }, [objectives, autoDetected]);

  const totalQsoPoints = useMemo(() => {
    return contacts.reduce((sum, c) => {
      const mode = c.mode?.toUpperCase();
      if (mode === 'CW' || ['RTTY', 'PSK31', 'OLIVIA', 'JS8'].includes(mode)) {
        return sum + 2;
      }
      return sum + 1;
    }, 0);
  }, [contacts]);

  const finalScore = totalQsoPoints * (totalMultiplier + 1);

  if (loading) {
    return <div className="card"><p>Loading objectives...</p></div>;
  }

  return (
    <div className="card objectives-card">
      <h2 className="card-title">WFD Objectives</h2>
      
      <div className="objectives-summary">
        <div className="objective-stat">
          <span className="objective-stat-value">{completedCount}/{WFD_OBJECTIVES.length}</span>
          <span className="objective-stat-label">Completed</span>
        </div>
        <div className="objective-stat">
          <span className="objective-stat-value">x{totalMultiplier + 1}</span>
          <span className="objective-stat-label">Multiplier (OM+1)</span>
        </div>
        <div className="objective-stat">
          <span className="objective-stat-value">{totalQsoPoints}</span>
          <span className="objective-stat-label">QSO Points</span>
        </div>
        <div className="objective-stat highlight">
          <span className="objective-stat-value">{finalScore.toLocaleString()}</span>
          <span className="objective-stat-label">Total Score</span>
        </div>
      </div>

      <div className="objectives-list">
        {WFD_OBJECTIVES.map(obj => {
          const isCompleted = objectives[obj.id]?.completed || autoDetected[obj.id];
          const isAuto = autoDetected[obj.id];
          
          return (
            <div 
              key={obj.id} 
              className={`objective-item ${isCompleted ? 'completed' : ''} ${isAuto ? 'auto-detected' : ''}`}
              onClick={() => !isAuto && toggleObjective(obj.id, objectives[obj.id]?.completed)}
              style={{ cursor: isAdmin && !isAuto ? 'pointer' : 'default' }}
            >
              <div className="objective-checkbox">
                {isCompleted ? '✓' : ''}
              </div>
              <div className="objective-content">
                <div className="objective-header">
                  <span className="objective-name">{obj.name}</span>
                  <span className="objective-multiplier">OM x{obj.multiplier}</span>
                </div>
                <p className="objective-description">{obj.description}</p>
                {isAuto && <span className="auto-badge">Auto-detected</span>}
              </div>
            </div>
          );
        })}
      </div>
      
      {!isAdmin && (
        <p className="objectives-note">Only admins can manually mark objectives as complete.</p>
      )}
    </div>
  );
}

export default ObjectivesTracker;

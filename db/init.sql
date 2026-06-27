-- Aurora Field Day Logger Database Schema

-- Whitelist of allowed callsigns
CREATE TABLE whitelist (
    id SERIAL PRIMARY KEY,
    callsign VARCHAR(20) UNIQUE NOT NULL,
    is_admin BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Cached callsign lookups
CREATE TABLE callsign_cache (
    callsign VARCHAR(20) PRIMARY KEY,
    name VARCHAR(255),
    grid_square VARCHAR(10),
    latitude DECIMAL(10, 7),
    longitude DECIMAL(10, 7),
    city VARCHAR(255),
    state VARCHAR(100),
    country VARCHAR(100),
    cached_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- QSO contacts log
CREATE TABLE contacts (
    id SERIAL PRIMARY KEY,
    station_callsign VARCHAR(20) NOT NULL,
    operator_callsign VARCHAR(20) NOT NULL,
    contact_callsign VARCHAR(20) NOT NULL,
    frequency DECIMAL(12, 4) NOT NULL,
    mode VARCHAR(20) NOT NULL,
    class VARCHAR(10) NOT NULL,
    section VARCHAR(10) NOT NULL,
    contest_type VARCHAR(10) NOT NULL DEFAULT 'WFD',
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    notes TEXT,
    -- Cached location data at time of contact
    contact_grid VARCHAR(10),
    contact_lat DECIMAL(10, 7),
    contact_lon DECIMAL(10, 7),
    contact_city VARCHAR(255),
    contact_state VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index for faster lookups
CREATE INDEX idx_contacts_station ON contacts(station_callsign);
CREATE INDEX idx_contacts_operator ON contacts(operator_callsign);
CREATE INDEX idx_contacts_contact ON contacts(contact_callsign);
CREATE INDEX idx_contacts_section ON contacts(section);
CREATE INDEX idx_contacts_timestamp ON contacts(timestamp DESC);
CREATE INDEX idx_callsign_cache_cached_at ON callsign_cache(cached_at);

-- Event settings (club QTH, etc.)
CREATE TABLE settings (
    key VARCHAR(50) PRIMARY KEY,
    value TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Objectives/bonuses tracking (used by both WFD and ARRL FD)
CREATE TABLE objectives (
    id VARCHAR(50) PRIMARY KEY,
    completed BOOLEAN DEFAULT FALSE,
    auto_detected BOOLEAN DEFAULT FALSE,
    completed_at TIMESTAMP WITH TIME ZONE,
    notes TEXT
);

-- Initialize default settings
INSERT INTO settings (key, value) VALUES 
    ('club_callsign', ''),
    ('club_grid', ''),
    ('club_section', ''),
    ('event_class', 'O'),
    ('event_category', '1'),
    ('event_type', 'WFD');

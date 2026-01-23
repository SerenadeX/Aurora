# Aurora

Winter Field Day Logger with real-time map visualization.

## Features

- **Callsign-based authentication** - Club members log in with their whitelisted callsign
- **Real-time updates** - See contacts appear instantly via WebSocket
- **Contact map** - Visualize QSOs on an interactive map
- **Callsign lookup** - Auto-lookup station info from HamQTH (cached in database)
- **PWA support** - Install on mobile devices for offline-capable access
- **Admin panel** - Manage whitelisted callsigns

## Quick Start

1. Copy `.env.example` to `.env` and set your admin callsign:
   ```bash
   cp .env.example .env
   ```

2. Edit `.env` with your callsign and optional HamQTH credentials:
   ```
   ADMIN_CALLSIGN=W1AW
   HAMQTH_USER=your_hamqth_username
   HAMQTH_PASS=your_hamqth_password
   ```

3. Start the application:
   ```bash
   docker-compose up --build
   ```

4. Open http://localhost:3000 in your browser

5. Log in with your admin callsign

## Architecture

```
aurora/
├── api/           # Express.js backend with Socket.IO
├── client/        # React PWA frontend
├── db/            # PostgreSQL initialization scripts
└── docker-compose.yml
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/auth/login` | POST | Authenticate with callsign |
| `/api/contacts` | GET | List all contacts |
| `/api/contacts` | POST | Log a new contact |
| `/api/callsign/:call` | GET | Lookup callsign info |
| `/api/stats` | GET | Get contact statistics |
| `/api/admin/whitelist` | GET | List whitelisted callsigns |
| `/api/admin/whitelist` | POST | Add callsign to whitelist |
| `/api/admin/whitelist/:call` | DELETE | Remove from whitelist |

## WFD Exchange

Aurora logs the standard Winter Field Day exchange:
- **Class** - Number of transmitters + category (e.g., 1O, 2I, 3H)
- **Section** - ARRL/RAC section (e.g., CO, ON, BC)

## Callsign Lookups

Aurora uses HamQTH for callsign lookups (free account required). Lookups are cached for 30 days to minimize API calls.

Sign up at: https://www.hamqth.com

## Mobile Installation (PWA)

1. Open Aurora in your mobile browser
2. Tap "Add to Home Screen" (iOS) or install prompt (Android)
3. Aurora will work like a native app

## License

MIT

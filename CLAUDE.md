# PROJECT: MULTIPLAYER WEB GAME HUB (WASM + P2P)

## Communication Protocol
- Always speak, explain, ask questions, and report status in **Vietnamese**.
- Code, commits, and comments remain in standard English.

## Architecture Constraints
- Server (< 10GB RAM): Node.js + better-sqlite3 + ws (Auth & WebRTC Signaling only).
- Client: Vite + React + TS + Tailwind + Zustand.
- Networking: WebRTC DataChannel (P2P), no game loop on server.
- Game Engine: Modular Wasm plugins loaded dynamically via `game.json`.

## Code Conventions
- Monorepo: `/server`, `/client`, `/games`.
- Strict typing, no `any`, modular functions.

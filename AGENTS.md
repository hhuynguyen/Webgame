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
<!-- graphify-rules-start (managed by `graphify init`) -->
## Use Graphify before grep

This repository is indexed by Graphify: a code graph over its call, dependency, and test structure, exposed through a connected Graphify MCP server. Before reaching for grep or reading files, use the Graphify tools your MCP client lists (their exact names and descriptions are in the server's tool list) for what the graph knows and a text search does not:

- find where a symbol, function, or class is defined (instead of grepping for it)
- understand how something works, or where a behavior is handled
- find who calls a function, or what it calls
- see what a change affects (its blast radius) and which tests cover it
- map a file's dependencies and dependents

Fall back to grep or file reads only for what the graph does not model: literal string or comment matches, non-indexed files, or reading a file you have already located. If no Graphify tools are listed, check the MCP server connection.
<!-- graphify-rules-end -->

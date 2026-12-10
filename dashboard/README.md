# Operator Command Console (102-File Frontend)

## Overview
Tactical operator interface built with **React 19**, **Vite 6**, **TypeScript 5**, **Tailwind CSS**, **Lucide Icons**, **TanStack Query**, and **Zustand**.

## Prerequisites
- **Node.js** `>= 20.19.0` (or `>= 22.12.0`) and **npm** `>= 10`
- Backend REST and WebSocket services running and reachable on configured endpoints

## Quick Start
1. Copy environment template and configure endpoints:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run strict TypeScript typecheck:
   ```bash
   npm run typecheck
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Build production bundle:
   ```bash
   npm run build
   ```

## Security & Architecture Notes
- JWT session tokens are stored in `sessionStorage` with automatic idle expiration and `401` redirect handling.
- WebSocket stream connections authenticate via subprotocols and reconnect with exponential backoff.
- All 102 files across config, entry, types, services, Zustand stores, layout, auth, pages, device tabs, device/stream/action/task/audit/deadman/loot components, hooks, and utilities share consistent TypeScript contracts.

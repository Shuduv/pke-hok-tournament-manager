# Architecture

## Application

React + TypeScript + Vite is a single-page PWA. UI components call the domain operations in `src/domain/tournament.ts`; persistence is isolated behind `TournamentData` in `src/services/data.ts`. `VITE_DATA_ADAPTER=local` selects `localData.ts`; `firebase` selects `firebaseData.ts`. The Firebase import is lazy and reports missing configuration rather than preventing local development.

## Data flow

The tournament is a versioned document-shaped record with teams, rounds, matches, and draw history embedded under one tournament ID. This keeps each critical transition within a single Realtime Database transaction boundary. Match result, round readiness, winner, scores, and Lucky Loser state are committed together. Client subscribers receive updates through Firebase listeners and unsubscribe when the app lifecycle ends.

Public records are mirrored at `/publicTournaments/{id}` with owner UIDs redacted. Organizer memberships are indexed at `/organizerTournaments/{uid}/{id}` so reads can be scoped to the signed-in user instead of listening to the entire private database. `/tournaments/{id}` is canonical. Projection/index writes happen after the canonical transaction and can briefly lag if the network fails. The canonical state remains authoritative; a retry or administrative repair may be needed for a stale projection. A future backend could maintain these projections atomically.

## Synchronization and concurrency

Firebase transactions at `/tournaments/{id}` serialize competing client transitions. Domain operations re-check status and versions against the latest transaction value; a stale or invalid attempt aborts. This prevents ordinary double-submits for results, rounds, and draws. Local mode uses browser `localStorage` and event notifications only; it is not multi-tab conflict-safe or multi-device synchronized.

## PWA and exports

Vite PWA precaches the shell and static files. Firebase data is not presented as offline-synchronized. JSON archives wrap a schema-versioned tournament object and are parsed with Zod. The print stylesheet can be used with the browser's Save as PDF feature. Cloudflare Pages serves the compiled SPA using `public/_redirects`.

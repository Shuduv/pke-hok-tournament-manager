# PKE HÖK Tournament Manager

Responsive, Hungarian-language tournament manager for PKE HÖK. The current workspace starts in a clearly marked **local development mode**, so the application can be used before Firebase credentials exist. Local mode is for one browser only; it is not authentication, authorization, or a production substitute.

## Start locally

Requirements: Node.js 20 or later and npm.

```sh
npm install
npm run dev
```

Open the local URL Vite prints. In local mode, the organizer login creates a browser-only development session; use any email and password. Tournament records are kept in this browser's `localStorage`. Clearing browser data removes them.

To verify a production build, run `npm run build` and `npm run preview`.
The automated domain suite runs with `npm test`; strict TypeScript checking is available via `npm run typecheck`.

## What's implemented

- Hungarian responsive dashboard and tournament workspace, with the supplied PKE HÖK logo, light/dark themes, and offline state indicator.
- Tournament setup, team registration, winner-only and score-based results, random round matchmaking, BYEs, Lucky Loser eligibility and draw, champion screen, history, and actual match-list bracket.
- Connected SVG bracket lines are derived from the team IDs in persisted consecutive rounds, including BYE advancement, Lucky Loser returns, and the champion. Round stats distinguish generated rounds, completed rounds, and played matches.
- Two tournament formats: the existing knockout mode and a generic round-robin league with one fixture per team pair, an automatically recalculated wins/losses/points table, head-to-head mini-tables, logged organizer tie-breaks, optional bronze match, and BO1/BO3/BO5 final series. If regular-season results change after playoffs, the old playoff results are archived before new qualification is allowed.
- Versioned JSON export and schema-validated JSON import. Imports open read-only and remain browser-local. Print view can be saved as PDF by the browser.
- Distinct local and Firebase adapters. Firebase operations use Realtime Database transactions at one tournament record; the Firebase adapter fails clearly when configuration is missing.
- Firebase Realtime Database rules, a Firebase CLI config, Vite PWA manifest/service worker, Cloudflare Pages SPA routing, and setup docs.

## Firebase setup

Firebase is optional for local development. To use production synchronization:

1. Create a Firebase project and add a Web app.
2. Enable **Authentication → Email/Password**. The app has sign-in, not sign-up, so create the first account under **Authentication → Users → Add user**. Do not put passwords in this repository.
3. Create a Realtime Database. Choose the location carefully; the Spark plan currently has product quotas and Firebase can change them. Check the current Firebase pricing/limits before an event.
4. Copy `.env.example` to `.env.local`, set `VITE_DATA_ADAPTER=firebase`, and replace the API key, Auth domain, and App ID placeholders with the values from **Project settings → Your apps → SDK setup and configuration**. The project ID and Realtime Database URL are prefilled for `pke-hok-tournament` in `europe-west1`. Web config is public; it is not a secret or an authorization control.
5. Copy the account UID from Authentication. In Realtime Database **Data**, create `/admins/<UID>` with boolean value `true` for the initial administrator. This is a deliberate console-only bootstrap; the app never grants admin based on first visit or a client-side claim. After signing in, use **Szervezők kezelése** to grant `/organizers/<UID>` to the first organizer or any additional account.
6. Deploy rules with Firebase CLI: `firebase deploy --only database`. Rules are also available for review in `firebase/database.rules.json`.
7. The admin grants organizer status in Realtime Database by setting `/organizers/<UID>` to `true`. Remove that value to revoke organizer access. Admins can access all tournaments; organizers can create tournaments and can edit only records listing them in `ownerUids`.
8. To let the second organizer co-manage an event, add them globally under **Szervezők kezelése**, then open the tournament as admin and add their UID in **Szervezői hozzáférés**. They will receive a scoped live listener for that tournament.
9. Restart Vite after changing environment variables. Create an initial tournament and share its public link by deploying the app on Cloudflare Pages.

For local rule iteration, install Firebase CLI and use the Realtime Database Emulator (`npm run test:rules`). Never use production rules with test credentials or commit `.env.local` or service account keys. The round-robin format adds an optional `format` field to tournament records; existing records without it remain knockout tournaments. The current root rule does not reject extra record fields, so the app can write the new format with the currently deployed rule. Deploy the updated `firebase/database.rules.json` to explicitly validate that `format` is either `knockout` or `roundRobin`.

## Cloudflare Pages

Connect the repository to Cloudflare Pages. Set the build command to `npm run build`, output directory to `dist`, and add the `VITE_*` Firebase variables in the Pages project settings. Keep `public/_redirects` enabled for SPA routes. Use HTTPS for PWA installation and Firebase Auth authorized domains. No application server is required.

The manifest and service worker cache static assets for the app shell. Live Firebase updates and changes require a network connection. Imported JSON archives can be viewed offline after opening them in the app.

### Install the app

- **Android:** Open the HTTPS site in Chrome and choose **Install app** or **Add to Home screen**.
- **iPhone/iPad:** Open in Safari, tap **Share**, then **Add to Home Screen**.
- **Desktop:** In a supported browser, use the install icon in the address bar or the browser's app menu.

## Important boundaries

Firebase Auth and the included rules are required for production organizer writes. The local adapter intentionally has no security guarantees. Public tournament records are published under a separate read-only path; private records are only available through organizer membership paths.

The Firebase rules enforce identity, admin/organizer membership, ownership, public visibility, basic shapes, and protected role assignments. Complex game invariants (such as proving that every submitted winner followed a legitimate played match) cannot be securely proven by an untrusted client using only Realtime Database rules. This architecture therefore treats authorized organizers as trusted for match/result correctness. A hostile or compromised organizer account can forge tournament state. Stronger server-verified transitions would require a trusted backend (for example Cloud Functions), which has not been added because the requested target is the Firebase Spark, no-maintained-server setup.

Application-level deletion removes the tournament and its public projection. It cannot promise immediate erasure from Firebase provider-managed backups, logs, or infrastructure retention.

## Further documentation

- [Architecture](docs/architecture.md)
- [Security and trust boundary](docs/security.md)
- [Tournament rules](docs/tournament-rules.md)
- [Deployment](docs/deployment.md)

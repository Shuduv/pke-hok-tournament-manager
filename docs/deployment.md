# Deployment

## Firebase

Create a Firebase project, enable Email/Password Auth, create Realtime Database, and configure `.env.local` from `.env.example`. Manually add the first `/admins/{uid}` record from the verified Auth UID. Deploy `firebase/database.rules.json` with `firebase deploy --only database`. Add organizers under `/organizers/{uid}` from the console as admin. Keep environment values in local ignored files or Cloudflare Pages environment settings; never commit service-account credentials.

Firebase Spark quotas vary by product and may change. Review the current Firebase pricing and Realtime Database quota page before an event. This app avoids server functions, file storage, polling, and continuous background work. Small-scale usage is the design target, not an uptime or quota guarantee.

## Cloudflare Pages

Use build command `npm run build` and output folder `dist`. Set all Firebase `VITE_*` variables and `VITE_DATA_ADAPTER=firebase` in the Pages build environment. `public/_redirects` provides SPA fallback. Configure the Pages hostname in Firebase Auth authorized domains. PWA installation requires HTTPS.

## Troubleshooting

- Missing config: verify `.env.local` field names, then restart Vite/rebuild Pages.
- Permission denied: verify the signed-in UID, `/organizers/{uid}`, `/admins/{uid}`, tournament `ownerUids`, and deployed rules.
- No public card: check `visibility: public` and the `/publicTournaments/{id}` projection.
- Offline: viewing already opened app files may work, but Firebase edits and live synchronization do not. Do not keep editing offline.

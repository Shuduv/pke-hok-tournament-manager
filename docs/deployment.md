# Deployment

## Firebase

Create a Firebase project, enable Email/Password Auth, create Realtime Database, and configure `.env.local` from `.env.example`. Manually add the first `/admins/{uid}` record from the verified Auth UID. Deploy `firebase/database.rules.json` with `firebase deploy --only database`. Add ordinary tournament organizers under `/organizers/{uid}` from the console as admin.

### Shared HÖK login

1. In Firebase Console → Authentication → Users, create one dedicated Email/Password account for the HÖK team. Set a strong shared password there and distribute it to members through your chosen secure channel. Do not put the password in this repository, `.env.local`, Cloudflare variables, or Realtime Database.
2. Copy that account's Firebase Auth UID. In Realtime Database, set `/globalOrganizers/{UID}` to the boolean `true`. Do not add this UID under `/admins`; the global organizer role provides tournament access without administrator powers. Only admins can change role records under the deployed rules.
3. Set `VITE_HOK_LOGIN_EMAIL` to the account's email identifier in local `.env.local` and in Cloudflare Pages → Settings → Environment variables for each build environment that should support HÖK login. This is a public build-time identifier, not a secret. The login screen shows only username `hok`; Firebase Authentication verifies the entered password.
4. Restart Vite locally or trigger a new Cloudflare Pages build after changing the variable. Deploy the updated application and `firebase/database.rules.json` when ready; this change does not deploy either one automatically.

Firebase web configuration and `VITE_HOK_LOGIN_EMAIL` are bundled into the client build and cannot be hidden securely. Keep credentials, service-account keys, and passwords out of client variables. The global organizer UID assignment is what grants authorization, enforced by Realtime Database rules.

Keep environment values in local ignored files or Cloudflare Pages build settings; never commit service-account credentials.

Firebase Spark quotas vary by product and may change. Review the current Firebase pricing and Realtime Database quota page before an event. This app avoids server functions, file storage, polling, and continuous background work. Small-scale usage is the design target, not an uptime or quota guarantee.

## Cloudflare Pages

Use build command `npm run build` and output folder `dist`. Set all Firebase `VITE_*` variables, `VITE_DATA_ADAPTER=firebase`, and `VITE_HOK_LOGIN_EMAIL` in the Pages build environment. `public/_redirects` provides SPA fallback. Configure the Pages hostname in Firebase Auth authorized domains. PWA installation requires HTTPS.

## Troubleshooting

- Missing config: verify `.env.local` field names, then restart Vite/rebuild Pages.
- Permission denied: verify the signed-in UID, `/organizers/{uid}`, `/admins/{uid}`, tournament `ownerUids`, and deployed rules.
- No public card: check `visibility: public` and the `/publicTournaments/{id}` projection.
- Offline: viewing already opened app files may work, but Firebase edits and live synchronization do not. Do not keep editing offline.

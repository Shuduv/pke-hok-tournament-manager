# Security and trust boundary

## Identity and roles

Production uses Firebase Authentication email/password. Application administrator membership is the boolean `/admins/{uid}` record; ordinary tournament-organizer membership is `/organizers/{uid}`; the shared HÖK-wide organizer role is `/globalOrganizers/{uid}`. Only an existing admin can change any of these role records. The `hok` username resolves to the build-time `VITE_HOK_LOGIN_EMAIL` account identifier, then Firebase Authentication verifies the password. The email identifier is public client configuration, not a secret; the password is never shipped to the client or stored in Realtime Database. Bootstrap the first admin manually in Firebase Console after confirming the account UID. Never bootstrap based on first visitor, email text, or local storage.

An organizer creates a tournament with their UID in `ownerUids`. Admins and global HÖK organizers can access any tournament, including private tournaments. Ordinary organizers can update only tournaments they own. Global organizers cannot modify `/admins` or assign roles. Public viewers can read only records whose visibility is `public` and `closed` is false. The local adapter is explicitly insecure and must never be deployed as the production data source.

## Rules

Rules deny at the database root and grant scoped access to the role, tournament, public projection, and organizer index paths. Role changes are admin-only. Rules perform basic field and string-length checks. A global organizer can read a missing tournament path as `null` so RTDB transactions can create it; existing private records remain readable only to admins, global organizers, and assigned organizers. Firebase omits empty `teams`, `rounds`, and nested lists such as `players` from stored records; the application schema defaults those missing paths to empty arrays, and the tournament rule does not require the empty `teams` or `rounds` paths to exist. Realtime Database Rules cannot count children of an arbitrary team map, so the 64-team limit is enforced by the application schema, not by a database child-count rule. Firebase web configuration is expected to be public; authorization comes from Auth and database rules.

Run the emulator-backed authorization suite with `npm run test:rules` after installing the Firebase CLI and Java. It checks private/public reads, admin listing, organizer ownership, unauthorized writes, deletion, and stale-session tombstone behavior using a demo project ID.

## Trust assumptions and limitations

Realtime Database rules cannot verify the complete tournament state machine, secure random sampling, or that a claimed match result is truthful. The client uses secure browser randomness and Firebase transactions to make normal concurrent actions consistent, but a malicious authorized organizer can write a fabricated state or choose an outcome directly. The rules are a security boundary against anonymous and unassigned users, not a trusted referee. If organizers are not trusted, move all state transitions and random draws to a trusted backend and deny direct client writes. This requires server-side compute outside the no-maintained-server design.

The local adapter supplies no authentication or authorization and is intended only for pre-Firebase development. Online deletion removes app-owned nodes, not provider backups or logs.

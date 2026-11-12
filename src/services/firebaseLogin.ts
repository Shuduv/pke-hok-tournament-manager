import { signInWithEmailAndPassword, type Auth, type UserCredential } from '@firebase/auth'

export function resolveLoginEmail(identifier: string, hokLoginEmail?: string): string {
  const login = identifier.trim()
  if (login.toLocaleLowerCase('en-US') === 'hok') {
    if (!hokLoginEmail?.trim()) throw new Error('A HÖK szervezői belépés nincs konfigurálva. Kérd az alkalmazás adminisztrátorát a beállításra.')
    return hokLoginEmail.trim()
  }
  if (!login.includes('@')) throw new Error('Ismeretlen felhasználónév. A HÖK belépéshez a „hok” nevet használd.')
  return login
}

export async function signInWithLogin(
  auth: Auth,
  identifier: string,
  password: string,
  hokLoginEmail?: string
): Promise<UserCredential> {
  const email = resolveLoginEmail(identifier, hokLoginEmail)
  try {
    return await signInWithEmailAndPassword(auth, email, password)
  } catch (error) {
    const code = (error as { code?: string })?.code
    if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
      throw new Error('A felhasználónév vagy a jelszó helytelen.')
    }
    if (code === 'auth/too-many-requests') throw new Error('Túl sok sikertelen próbálkozás. Várj egy kicsit, majd próbáld újra.')
    if (code === 'auth/network-request-failed') throw new Error('Nem sikerült kapcsolódni a bejelentkezési szolgáltatáshoz. Ellenőrizd az internetkapcsolatot.')
    if (code === 'auth/invalid-email') throw new Error('A bejelentkezési azonosító érvénytelen.')
    throw new Error('Nem sikerült bejelentkezni. Ellenőrizd az adatokat, majd próbáld újra.')
  }
}

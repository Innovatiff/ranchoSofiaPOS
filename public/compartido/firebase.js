// Inicialización de Firebase (Auth + Firestore con caché local para trabajar sin conexión).
import { initializeApp, deleteApp } from '../vendor/firebase/firebase-app.js';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  createUserWithEmailAndPassword, sendPasswordResetEmail, updatePassword,
  reauthenticateWithCredential, EmailAuthProvider,
} from '../vendor/firebase/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache,
  connectFirestoreEmulator,
} from '../vendor/firebase/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

// En localhost se usan los emuladores (npm run emuladores) y nunca los datos reales.
export const EMULADOR = ['localhost', '127.0.0.1'].includes(location.hostname);
const config = EMULADOR ? { ...firebaseConfig, projectId: 'demo-rancho-sofia', apiKey: 'demo-clave' } : firebaseConfig;

export const app = initializeApp(config);
export const auth = getAuth(app);

function crearFirestore() {
  try {
    return initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch (e) {
    console.warn('Sin caché persistente, se usa memoria:', e);
    return initializeFirestore(app, { localCache: memoryLocalCache() });
  }
}
export const db = crearFirestore();

if (EMULADOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/**
 * Crea una cuenta de acceso SIN cerrar la sesión del gerente
 * (se usa una segunda instancia de la app solo para el alta).
 */
export async function crearCuentaAuth(email, contrasena) {
  const secundaria = initializeApp(config, 'alta-' + Date.now());
  try {
    const auth2 = getAuth(secundaria);
    if (EMULADOR) connectAuthEmulator(auth2, 'http://127.0.0.1:9099', { disableWarnings: true });
    const cred = await createUserWithEmailAndPassword(auth2, email, contrasena);
    const uid = cred.user.uid;
    await signOut(auth2);
    return uid;
  } finally {
    await deleteApp(secundaria).catch(() => {});
  }
}

export {
  onAuthStateChanged, signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword,
  sendPasswordResetEmail, updatePassword, reauthenticateWithCredential, EmailAuthProvider,
};

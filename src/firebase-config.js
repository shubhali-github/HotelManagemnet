// Firebase web app config. Paste the values from:
// Firebase Console > Project settings > Your apps > Web app > SDK setup and configuration > Config
// These values are not secret (they ship inside every Firebase website).
// Data is protected by firestore.rules. Values in a .env file (VITE_FIREBASE_*) override these.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCsYc5QbHVDgAQSkJgAY2npZ80s_j3OUXU',
  authDomain: 'hotel-manager-c5bb3.firebaseapp.com',
  projectId: 'hotel-manager-c5bb3',
  storageBucket: 'hotel-manager-c5bb3.firebasestorage.app',
  messagingSenderId: '402183358645',
  appId: '1:402183358645:web:438c7687aa77c8cec356fc',
};

// Staff log in with a short Login ID (e.g. "ravi"). Behind the scenes it becomes
// ravi@<hotel-id>.<STAFF_EMAIL_DOMAIN> in Firebase Authentication.
export const STAFF_EMAIL_DOMAIN = 'hotelstaff.app';

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-analytics.js";

const firebaseConfig = {
  apiKey: "AIzaSyBqmlj1c6_xUNQMtACEXT8HSWwbgngu1-0",
  authDomain: "piyaleeksik.firebaseapp.com",
  projectId: "piyaleeksik",
  storageBucket: "piyaleeksik.firebasestorage.app",
  messagingSenderId: "246885297930",
  appId: "1:246885297930:web:ab9718a5942921f2b354f3",
  measurementId: "G-D8H9WE7S9Q",
};

export const app = initializeApp(firebaseConfig);

// Bodrum katlar dahil internetsiz (offline) destekli Firestore
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

isSupported()
  .then((supported) => {
    if (supported) getAnalytics(app);
  })
  .catch(() => {});

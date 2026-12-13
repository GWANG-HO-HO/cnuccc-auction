import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, signOut, setPersistence, browserSessionPersistence } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { getDatabase, ref, onValue, set, runTransaction } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-database.js';
const app = initializeApp({apiKey:'AIzaSyAfrFj8S9x-NPQnLb5c9FZjdI1bghMTl1Q',authDomain:'cnuccc.firebaseapp.com',databaseURL:'https://cnuccc-default-rtdb.asia-southeast1.firebasedatabase.app',projectId:'cnuccc',storageBucket:'cnuccc.firebasestorage.app',messagingSenderId:'884767136445',appId:'1:884767136445:web:d681d33f89a5201b3c75d4'});
const auth=getAuth(app), db=getDatabase(app), HOST='rNdfrwaRByNSjpZtwaETyDZ4G8S2';
export {auth,db,HOST,onAuthStateChanged,signInAnonymously,signInWithEmailAndPassword,signOut,setPersistence,browserSessionPersistence,ref,onValue,set,runTransaction};

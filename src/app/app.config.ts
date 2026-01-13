import { ApplicationConfig, importProvidersFrom } from '@angular/core';
import { provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';

import { provideFirebaseApp, initializeApp } from '@angular/fire/app';
import { provideAuth, getAuth } from '@angular/fire/auth';
import { provideFirestore, getFirestore } from '@angular/fire/firestore';
import { provideFunctions, getFunctions } from '@angular/fire/functions';

import { routes } from './app.routes'; // We'll define this below

import { provideAnimations } from '@angular/platform-browser/animations';
import { provideStorage, getStorage } from '@angular/fire/storage';

import 'chart.js/auto';



const firebaseConfig = {
  apiKey: "AIzaSyCYBjqkrgoJsRB9SBsBIU-55fkIJEmpOf8",
  authDomain: "quicklog-f7374.firebaseapp.com",
  projectId: "quicklog-f7374",
  storageBucket: "quicklog-f7374.firebasestorage.app",
  messagingSenderId: "744606274496",
  appId: "1:744606274496:web:ce11fc6d7b7bc885d1ae25",
  measurementId: "G-1XBJ9HZRYP"
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    // Firebase SDK modular
    provideFirebaseApp(() => initializeApp(firebaseConfig)),
    provideAuth(() => getAuth()),
    provideFirestore(() => getFirestore()),
    provideFunctions(() => getFunctions(undefined, 'us-central1')),
    provideAnimations(),
    provideStorage(() => getStorage()),
  ]
};




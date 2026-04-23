import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'agent_water' | 'agent_electricity' | 'admin';
}

export interface Report {
  id: string;
  type: 'water' | 'electricity';
  zone: string;
  status: 'reported' | 'validating' | 'repair' | 'resolved';
  description: string;
  reporterId: string;
  createdAt: any;
  updatedAt: any;
  confirmedCount: number;
  isConfirmed: boolean;
  lat: number;
  lng: number;
}

export interface Comment {
  id: string;
  reportId: string;
  authorId: string;
  authorRole: string;
  text: string;
  createdAt: any;
}

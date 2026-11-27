import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import { ApiClient, type Note } from './api.ts';
import { Session } from './session.ts';

/** Local Docker gateway by default. Reach it from a USB phone with `adb reverse tcp:8080 tcp:8080`. */
export const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080/api';
export const webUrl = process.env.EXPO_PUBLIC_WEB_URL ?? 'https://scalelab-eta.vercel.app';

export const session = new Session(new ApiClient({ baseUrl: apiUrl, store: SecureStore, release: !__DEV__ }), SecureStore);
session.boot();

/** The session, re-rendering the caller on every change. */
export function useSession() {
  useSyncExternalStore(session.subscribe, session.getVersion);
  return session;
}

// GET /notes/:id drops `owner` and `permission`, so the editor starts from the list copy.
const opened = new Map<string, Note>();
export const openedNote = (id: string) => opened.get(id);

/** Opens the editor on `note`, or on a new note filed in `folderId`. */
export function openNote(note?: Note, folderId?: string | null) {
  if (note) opened.set(note.id, note);
  router.push({ pathname: '/note', params: note ? { id: note.id } : folderId ? { folderId } : {} });
}

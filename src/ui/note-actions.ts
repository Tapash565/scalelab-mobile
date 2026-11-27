import * as Haptics from 'expo-haptics';

import type { Note } from '@/lib/api';
import { session } from '@/lib/store';

import { errorText } from './common';
import { useOverlay } from './overlay';

/** Pin, trash (with Undo) and move, shared by the note list and the editor. Each resolves to null on failure. */
export function useNoteActions() {
  const { toast, pick } = useOverlay();

  const togglePin = async (note: Note) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const updated = await session.api.setPinned(note.id, !note.pinned);
      toast(updated.pinned ? 'Pinned to the top' : 'Unpinned');
      return updated;
    } catch (e) {
      toast(errorText(e));
      return null;
    }
  };

  const trash = async (note: Note) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await session.api.deleteNote(note.id);
    } catch (e) {
      toast(errorText(e));
      return null;
    }
    session.refreshFolders().catch(() => {});
    toast('Moved to trash', {
      label: 'Undo',
      onPress: () =>
        session.api.restoreNote(note.id).then(
          () => session.noteChanged(),
          (e) => toast(errorText(e)),
        ),
    });
    return true;
  };

  /** Asks for a folder, then files the server's copy there (the list copy may be older than the note). */
  const move = async (note: Note) => {
    const key = await pick({
      title: 'Move to folder',
      options: [{ id: null, name: 'No folder' }, ...session.folders].map((f) => ({
        key: f.id ?? '',
        label: f.name,
        icon: f.id === note.folderId ? 'check-circle' : 'radio-button-unchecked',
        active: f.id === note.folderId,
      })),
    });
    if (key == null || (key || null) === note.folderId) return null;
    try {
      const fresh = await session.api.getNote(note.id);
      await session.api.updateNote(note.id, fresh.title, fresh.content, key || null);
      session.noteChanged();
      toast(key ? `Moved to ${session.folders.find((f) => f.id === key)?.name}` : 'Removed from folder');
      return true;
    } catch (e) {
      toast(errorText(e));
      return null;
    }
  };

  /** Long-press menu for one of the user's own notes. */
  const menu = (note: Note) =>
    pick({
      title: note.title || 'Untitled',
      options: [
        { key: 'pin', label: note.pinned ? 'Unpin' : 'Pin to top', icon: 'push-pin' },
        ...(session.folders.length ? [{ key: 'move', label: 'Move to folder', icon: 'drive-file-move' as const }] : []),
        { key: 'trash', label: 'Move to trash', icon: 'delete-outline' },
      ],
    });

  return { togglePin, trash, move, menu };
}

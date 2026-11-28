import type { Note } from '@/lib/api';
import { session } from '@/lib/store';

import { errorText } from './common';
import { useOverlay } from './overlay';

const count = (n: number) => (n === 1 ? '1 note' : `${n} notes`);

/**
 * Pin and trash (with Undo), shared by the note list and the editor, and moving notes in and out of folders. The list
 * runs these on a multi-selection. The API has no bulk endpoints, so each note is one request (the client waits out 429s).
 */
export function useNoteActions() {
  const { toast, pick } = useOverlay();

  const togglePin = async (note: Note) => {
    try {
      const updated = await session.api.setPinned(note.id, !note.pinned);
      toast(updated.pinned ? 'Pinned to the top' : 'Unpinned');
      return updated;
    } catch (e) {
      toast(errorText(e));
      return null;
    }
  };

  /** Moves notes to the trash, with Undo. Returns the ids that went. */
  const trashMany = async (notes: Note[]) => {
    const gone: string[] = [];
    let error: unknown = null;
    for (const note of notes) {
      try {
        await session.api.deleteNote(note.id);
        gone.push(note.id);
      } catch (e) {
        error = e;
      }
    }
    session.refreshFolders().catch(() => {});
    if (error) toast(gone.length ? `${errorText(error)} ${count(notes.length - gone.length)} not moved to the trash.` : errorText(error));
    else
      toast(gone.length === 1 ? 'Moved to trash' : `Moved ${count(gone.length)} to trash`, {
        label: 'Undo',
        onPress: () =>
          Promise.all(gone.map((id) => session.api.restoreNote(id))).then(
            () => session.noteChanged(),
            (e) => toast(errorText(e)),
          ),
      });
    return gone;
  };

  const trash = async (note: Note) => ((await trashMany([note])).length ? true : null);

  /** Files each note in `folderId` (null: no folder), from the server's copy, since the list copy may be older. Returns the last error. */
  const file = async (notes: Note[], folderId: string | null) => {
    let error: unknown = null;
    for (const note of notes) {
      try {
        const fresh = await session.api.getNote(note.id);
        await session.api.updateNote(note.id, fresh.title, fresh.content, folderId);
      } catch (e) {
        error = e;
      }
    }
    session.noteChanged();
    return error;
  };

  /** Asks for a folder, then moves the notes there. */
  const move = async (notes: Note[]) => {
    const current = notes.every((n) => n.folderId === notes[0]?.folderId) ? notes[0]?.folderId : undefined;
    const key = await pick({
      title: notes.length === 1 ? 'Move to folder' : `Move ${count(notes.length)} to folder`,
      options: [{ id: null, name: 'No folder' }, ...session.folders].map((f) => ({
        key: f.id ?? '',
        label: f.name,
        icon: f.id === current ? 'check-circle' : 'radio-button-unchecked',
        active: f.id === current,
      })),
    });
    if (key == null) return null;
    const folderId = key || null;
    const todo = notes.filter((n) => n.folderId !== folderId);
    if (!todo.length) return true;
    const error = await file(todo, folderId);
    if (error) {
      toast(errorText(error));
      return null;
    }
    toast(folderId ? `Moved ${count(todo.length)} to ${session.folders.find((f) => f.id === folderId)?.name}` : `Removed ${count(todo.length)} from folders`);
    return true;
  };

  /**
   * Takes the notes that are in a folder out of it, either keeping them (they stay under All notes) or moving them to the
   * trash too. Trashed ones lose the folder first, so restoring one doesn't put it back. Returns the ids that were trashed.
   */
  const removeFromFolder = async (notes: Note[]) => {
    const filed = notes.filter((n) => n.folderId);
    if (!filed.length) return null;
    const choice = await pick({
      title: filed.length === 1 ? 'Remove from folder' : `Remove ${count(filed.length)} from folders`,
      options: [
        { key: 'unfile', label: 'Remove from folder only', icon: 'folder-off' },
        { key: 'trash', label: 'Remove from folder and move to trash', icon: 'delete-outline' },
      ],
    });
    if (choice == null) return null;
    const error = await file(filed, null);
    if (error) {
      toast(errorText(error));
      return null;
    }
    if (choice === 'trash') return trashMany(filed);
    toast(`Removed ${count(filed.length)} from ${filed.length === 1 ? 'its folder' : 'folders'}`);
    return [];
  };

  return { togglePin, trash, trashMany, move, removeFromFolder };
}

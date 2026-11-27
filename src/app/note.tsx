import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiException, canEdit, isShared } from '@/lib/api';
import { openedNote, session, useSession } from '@/lib/store';
import { Banner, errorText, Header } from '@/ui/common';
import { Dialog, useOverlay } from '@/ui/overlay';
import { Icon, SoftButton, SoftChip, SoftField, SoftIconButton, SoftSurface, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

/** Creates a note (no `id`), or edits or views one. `draft=1` reopens text kept from a session that ended. */
export default function NoteEditor() {
  const params = useLocalSearchParams<{ id?: string; folderId?: string; draft?: string }>();
  const s = useSession();
  const t = useTheme();
  const navigation = useNavigation();
  const { toast, confirm, pick } = useOverlay();

  const noteId = params.id;
  const [{ note, draft, userId }] = useState(() => ({
    note: noteId ? openedNote(noteId) : undefined,
    draft: params.draft ? session.draft() : null,
    userId: session.profile?.id,
  }));
  const isOwner = !note || !isShared(note);
  const editable = !note || canEdit(note);

  // What the server has; `dirty` compares against it.
  const [saved, setSaved] = useState({ title: note?.title ?? '', content: note?.content ?? '', folderId: note?.folderId ?? params.folderId ?? null });
  const [title, setTitle] = useState(draft?.title ?? saved.title);
  const [content, setContent] = useState(draft?.content ?? saved.content);
  const [folderId, setFolderId] = useState(saved.folderId);
  /** The list copy can be hours old; Save waits for the server copy so it can't overwrite newer edits. */
  const [loadingNote, setLoadingNote] = useState(noteId != null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [sharing, setSharing] = useState(false);

  const dirty = title !== saved.title || content !== saved.content || (noteId != null && folderId !== saved.folderId);
  const latest = useRef({ title, content, dirty });
  useEffect(() => {
    latest.current = { title, content, dirty };
  });

  useEffect(() => {
    if (draft) session.clearDraft();
  }, [draft]);

  useEffect(() => {
    if (!noteId) return;
    let live = true;
    session.api
      .getNote(noteId)
      .then((fresh) => {
        if (!live) return;
        const untouched = !latest.current.dirty;
        setSaved({ title: fresh.title, content: fresh.content, folderId: fresh.folderId });
        if (untouched) {
          setTitle(fresh.title);
          setContent(fresh.content);
          setFolderId(fresh.folderId);
        }
      })
      .catch((e) => {
        if (!live) return;
        toast(errorText(e));
        if (e instanceof ApiException && e.status === 404) {
          session.noteChanged(); // Deleted elsewhere; the list reloads.
          setLeaving(true);
        }
      })
      .finally(() => live && setLoadingNote(false));
    return () => {
      live = false;
    };
  }, [noteId, toast]);

  // Closed without asking because the session ended: keep the text to offer back after sign-in.
  useEffect(
    () => () => {
      const l = latest.current;
      if (session.status !== 'ready' && editable && l.dirty && userId) session.keepDraft(userId, { title: l.title, content: l.content });
    },
    [editable, userId],
  );

  usePreventRemove(editable && dirty && !leaving, ({ data }) => {
    confirm({ title: 'Discard changes?', message: 'Your edits to this note have not been saved.', action: 'Discard', destructive: true }).then(
      (discard) => discard && navigation.dispatch(data.action),
    );
  });

  // Runs after the render that lifted the discard guard.
  useEffect(() => {
    if (!leaving) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [leaving]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const finalTitle = title.trim() || 'Untitled';
      if (noteId) await session.api.updateNote(noteId, finalTitle, content, folderId, !isOwner);
      else await session.api.createNote(finalTitle, content, folderId);
      session.noteChanged();
      setLeaving(true);
    });

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete note?',
      message: `"${saved.title}" will be deleted for you and for everyone it is shared with.`,
      action: 'Delete',
      destructive: true,
    });
    if (!ok || !noteId) return;
    await run(async () => {
      await session.api.deleteNote(noteId);
      session.noteChanged();
      setLeaving(true);
    });
  };

  const share = (userIdToShare: string, permission: 'VIEW' | 'EDIT') => {
    setSharing(false);
    run(async () => {
      await session.api.shareNote(noteId!, userIdToShare, permission);
      toast('Note shared');
    });
  };

  const pickFolder = async () => {
    const key = await pick({
      title: 'Folder',
      options: [{ id: null, name: 'No folder' }, ...s.folders].map((f) => ({
        key: f.id ?? '',
        label: f.name,
        icon: f.id === folderId ? 'check-circle' : 'radio-button-unchecked',
        active: f.id === folderId,
      })),
    });
    if (key != null) setFolderId(key || null);
  };

  const folderKnown = folderId == null || s.folders.some((f) => f.id === folderId);
  const folderName = s.folders.find((f) => f.id === folderId)?.name ?? 'No folder';

  return (
    <SafeAreaView style={styles.fill}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Header
          left={<SoftIconButton flat icon="arrow-back" label="Back" onPress={() => router.back()} />}
          title={noteId ? (editable ? 'Edit note' : 'Shared note') : 'New note'}
          right={
            <View style={styles.actions}>
              {loadingNote ? <ActivityIndicator color={t.primary} accessibilityLabel="Loading note" /> : null}
              {noteId && isOwner ? (
                <>
                  <SoftIconButton flat icon="person-add-alt" label="Share note" onPress={busy ? undefined : () => setSharing(true)} />
                  <SoftIconButton flat icon="delete-outline" label="Delete note" onPress={busy ? undefined : remove} />
                </>
              ) : null}
              {editable ? <SoftButton label="Save" compact busy={busy} onPress={busy || loadingNote ? undefined : save} /> : null}
            </View>
          }
        />
        {note && isShared(note) ? (
          <Banner icon="group" text={`Shared by ${note.ownerName}  ·  ${canEdit(note) ? 'Can edit' : 'View only'}`} />
        ) : null}
        {draft ? <Banner icon="restore" text="Restored the note you were writing when you were signed out. Save it or discard it." /> : null}
        <View style={styles.page}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            editable={editable}
            maxLength={200}
            placeholder="Title"
            placeholderTextColor={t.muted}
            accessibilityLabel="Title"
            autoCapitalize="sentences"
            returnKeyType="next"
            submitBehavior="submit"
            style={[styles.title, { color: t.text }]}
          />
          <TextInput
            value={content}
            onChangeText={setContent}
            editable={editable}
            multiline
            placeholder={editable ? 'Start writing' : undefined}
            placeholderTextColor={t.muted}
            accessibilityLabel="Note text"
            autoCapitalize="sentences"
            textAlignVertical="top"
            style={[styles.body, { color: t.text }]}
          />
        </View>
        {/* Rides above the keyboard. Only the owner can file a note, and only once the folder list is known. */}
        {isOwner && s.folders.length > 0 && folderKnown ? (
          <View style={[styles.folderBar, { borderTopColor: t.border }]}>
            <SoftSurface
              flat
              radius={12}
              label={`Folder: ${folderName}. Change folder`}
              onPress={editable && !loadingNote ? pickFolder : undefined}
              style={styles.folder}
            >
              <Icon name="folder-open" size={20} />
              <T numberOfLines={1} style={styles.shrink}>{folderName}</T>
              <Icon name="expand-less" size={20} />
            </SoftSurface>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {sharing ? <ShareDialog onClose={() => setSharing(false)} onShare={share} /> : null}
    </SafeAreaView>
  );
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Asks for the recipient's user ID and permission. */
function ShareDialog({ onClose, onShare }: { onClose: () => void; onShare: (userId: string, permission: 'VIEW' | 'EDIT') => void }) {
  const input = useRef<TextInput>(null);
  const [userId, setUserId] = useState('');
  const [permission, setPermission] = useState<'VIEW' | 'EDIT'>('VIEW');
  const [error, setError] = useState<string | null>(null);
  const submit = () => (uuid.test(userId.trim()) ? onShare(userId.trim(), permission) : setError('Paste the full user ID'));
  return (
    <Dialog
      title="Share note"
      onClose={onClose}
      focus={input}
      actions={[
        { label: 'Cancel', onPress: onClose },
        { label: 'Share', onPress: submit },
      ]}
    >
      <T variant="bodyLarge" style={styles.gap}>Ask the person for the user ID shown on their Profile tab.</T>
      <SoftField
        label="User ID"
        ref={input}
        value={userId}
        onChangeText={(v) => {
          setUserId(v);
          setError(null);
        }}
        error={error}
        autoCapitalize="none" autoCorrect={false} onSubmitEditing={submit} />
      {/* Wraps: at a large system font the second chip drops to the next line. */}
      <View style={styles.chips}>
        <SoftChip label="Can view" icon="visibility" selected={permission === 'VIEW'} onPress={() => setPermission('VIEW')} />
        <SoftChip label="Can edit" icon="edit" selected={permission === 'EDIT'} onPress={() => setPermission('EDIT')} />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 },
  page: { flex: 1, paddingHorizontal: 20, paddingTop: 12 },
  title: { fontSize: 24, fontWeight: '700', paddingVertical: 4 },
  body: { flex: 1, fontSize: 16, lineHeight: 26, marginTop: 12, paddingVertical: 0 },
  folderBar: { borderTopWidth: 1, paddingHorizontal: 12, paddingVertical: 4, alignItems: 'flex-start' },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, maxWidth: '100%' },
  gap: { marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
});

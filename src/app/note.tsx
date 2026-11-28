import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share as SystemShare, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiException, canEdit, isShared, type Note, type Permission, type Share } from '@/lib/api';
import { type Block, blocks, kindOf, parseLines, progress, replaceLines, splitItem, toggleItem, toggleLine } from '@/lib/checklist';
import { openedNote, session, takeIncoming, useSession } from '@/lib/store';
import { Banner, errorText, Header } from '@/ui/common';
import { useNoteActions } from '@/ui/note-actions';
import { Dialog, useOverlay } from '@/ui/overlay';
import { Icon, Meter, SoftChip, SoftField, SoftIconButton, SoftSurface, T } from '@/ui/soft';
import { fonts, useTheme } from '@/ui/theme';

/** Pause in typing before an autosave. */
const saveDelayMs = 900;

type Fields = { title: string; content: string; folderId: string | null };

/**
 * Creates a note (no `id`), or edits or views one. Saves by itself a moment after typing stops.
 * `draft=1` reopens text kept from a session that ended; `incoming=1` takes text shared from another app.
 */
export default function NoteEditor() {
  const params = useLocalSearchParams<{ id?: string; folderId?: string; draft?: string; incoming?: string }>();
  const s = useSession();
  const t = useTheme();
  const { toast, confirm, pick } = useOverlay();
  const actions = useNoteActions();

  const [{ note, start, userId }] = useState(() => {
    const opened = params.id ? openedNote(params.id) : undefined;
    const draft = params.draft ? session.draft() : null;
    const incoming = params.incoming ? takeIncoming() : null;
    return {
      note: opened,
      start: draft ?? incoming,
      userId: session.profile?.id,
    };
  });
  const isOwner = !note || !isShared(note);
  const editable = (!note || canEdit(note)) && !note?.deletedAt;

  /** Set once a new note has been created by the first save. The ref serves async code, the state the render. */
  const id = useRef(params.id);
  const [noteId, setNoteId] = useState(params.id);
  // What the server has; `dirty` compares against it.
  const [saved, setSaved] = useState<Fields>({ title: note?.title ?? '', content: note?.content ?? '', folderId: note?.folderId ?? params.folderId ?? null });
  const [title, setTitle] = useState(start?.title ?? saved.title);
  const [content, setContent] = useState(start?.content ?? saved.content);
  const [folderId, setFolderId] = useState(saved.folderId);
  const [pinned, setPinned] = useState(note?.pinned ?? false);
  /** The list copy can be hours old; nothing saves until the server copy is in. */
  const [loadingNote, setLoadingNote] = useState(params.id != null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const [mode, setMode] = useState<'edit' | 'read'>(() => (!editable || (note && progress(note.content).total > 0) ? 'read' : 'edit'));
  const [leaving, setLeaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** The body's fields by block key. */
  const inputs = useRef(new Map<string, TextInput>());
  /** The body's last cursor: the block (by its first line) and how far into its text. Null once the title has focus. */
  const cursor = useRef<{ start: number; offset: number } | null>(null);
  /** Where to put the cursor after the next render, once a split or toggle has made the field it needs. */
  const focusNext = useRef<{ line: number; col: number } | null>(null);

  const dirty = title !== saved.title || content !== saved.content || folderId !== saved.folderId;
  const latest = useRef({ title, content, folderId, saved, dirty });
  useEffect(() => {
    latest.current = { title, content, folderId, saved, dirty };
  });
  /** True once anything was saved, so the lists reload when the editor closes. */
  const changed = useRef(false);

  useEffect(() => {
    if (start && params.draft) session.clearDraft();
  }, [start, params.draft]);

  useEffect(() => {
    if (!params.id) return;
    let live = true;
    session.api
      .getNote(params.id)
      .then((fresh) => {
        if (!live) return;
        const untouched = !latest.current.dirty;
        const server = { title: fresh.title, content: fresh.content, folderId: fresh.folderId };
        setSaved(server);
        setPinned(fresh.pinned);
        if (untouched) {
          setTitle(server.title);
          setContent(server.content);
          setFolderId(server.folderId);
          if (progress(server.content).total > 0) setMode('read');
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
  }, [params.id, toast]);

  const inFlight = useRef<Promise<boolean> | null>(null);
  /** Saves what is on screen now. One request at a time; a call during a save waits, then saves anything newer. */
  const save = useCallback(async (): Promise<boolean> => {
    while (inFlight.current) await inFlight.current;
    const snap: Fields = { title: latest.current.title, content: latest.current.content, folderId: latest.current.folderId };
    const base = latest.current.saved;
    if (snap.title === base.title && snap.content === base.content && snap.folderId === base.folderId) return true;
    if (!id.current && !snap.title.trim() && !snap.content.trim()) return true; // Never create an empty note.
    const run = (async () => {
      setSaveState('saving');
      try {
        const finalTitle = snap.title.trim() || 'Untitled';
        if (id.current) await session.api.updateNote(id.current, finalTitle, snap.content, snap.folderId, !isOwner);
        else {
          id.current = (await session.api.createNote(finalTitle, snap.content, snap.folderId)).id;
          setNoteId(id.current);
        }
        latest.current.saved = snap;
        setSaved(snap);
        changed.current = true;
        setSaveState('idle');
        return true;
      } catch {
        setSaveState('failed');
        return false;
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, [isOwner]);

  useEffect(() => {
    if (!editable || loadingNote || !dirty || saveState === 'failed') return;
    const timer = setTimeout(save, saveDelayMs);
    return () => clearTimeout(timer);
  }, [title, content, folderId, editable, loadingNote, dirty, saveState, save]);

  // Lists reload once, when the editor closes, rather than on every autosave.
  useEffect(
    () => () => {
      if (changed.current) session.noteChanged();
    },
    [],
  );

  // Closed without asking because the session ended: keep the text to offer back after sign-in.
  useEffect(
    () => () => {
      const l = latest.current;
      if (session.status !== 'ready' && editable && l.dirty && userId) session.keepDraft(userId, { title: l.title, content: l.content });
    },
    [editable, userId],
  );

  // Back saves first. Only a failed save asks whether to drop the edits.
  usePreventRemove(editable && (dirty || saveState === 'saving') && !leaving, () => {
    save().then(async (ok) => {
      if (ok || (await confirm({ title: 'Discard changes?', message: 'Your latest edits could not be saved.', action: 'Discard', destructive: true })))
        setLeaving(true);
    });
  });

  // Runs after the render that lifted the guard.
  useEffect(() => {
    if (!leaving) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [leaving]);

  const asNote = (): Note => ({
    id: id.current!,
    title: title.trim() || 'Untitled',
    content,
    folderId,
    createdAt: note?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    pinned,
    deletedAt: null,
  });

  /** Some actions need the note on the server first. */
  const ensureSaved = async () => {
    if (await save()) return !!id.current;
    toast('Save the note first: it could not be saved.');
    return false;
  };

  const togglePin = async () => {
    if (!(await ensureSaved())) return;
    const updated = await actions.togglePin(asNote());
    if (updated) {
      setPinned(updated.pinned);
      changed.current = true;
    }
  };

  const showMenu = async () => {
    const choice = await pick({
      title: 'Note',
      options: [
        ...(isOwner ? [{ key: 'share', label: 'Share with people', icon: 'person-add-alt' as const }] : []),
        { key: 'send', label: 'Send to another app', icon: 'ios-share' },
        { key: 'copy', label: 'Copy text', icon: 'content-copy' },
        ...(isOwner && id.current ? [{ key: 'trash', label: 'Move to trash', icon: 'delete-outline' as const }] : []),
      ],
    });
    if (choice === 'share') {
      if (await ensureSaved()) setSharing(true);
    } else if (choice === 'send') {
      SystemShare.share({ title: title.trim() || 'Untitled', message: [title.trim(), content.trim()].filter(Boolean).join('\n\n') }).catch(() => {});
    } else if (choice === 'copy') {
      await Clipboard.setStringAsync([title.trim(), content].filter(Boolean).join('\n\n'));
      toast('Copied');
    } else if (choice === 'trash') {
      if (!(await save()) && !(await confirm({ title: 'Move to trash?', message: 'Your latest edits were not saved.', action: 'Move to trash', destructive: true })))
        return;
      if (await actions.trash(asNote())) setLeaving(true);
    }
  };

  /** Any new edit after a failed save lets autosave try again. */
  const touch = () => saveState === 'failed' && setSaveState('idle');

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
    if (key == null) return;
    touch();
    setFolderId(key || null);
  };

  // The body is one field per checklist item or bullet and one per run of plain lines; `content` stays the `- [ ] ` / `- ` text the web reads.
  const list = blocks(content);
  const blockKey = (b: Block) => `${b.kind}${b.start}`;

  /** Puts the cursor `col` characters into line `line`, in whichever field draws it. */
  const focusAt = (line: number, col: number) => {
    const b = list.findLast((x) => x.start <= line);
    if (!b) return;
    const input = inputs.current.get(blockKey(b));
    const at = b.kind !== 'text' ? col : b.text.split('\n').slice(0, line - b.start).reduce((n, l) => n + l.length + 1, 0) + col;
    input?.focus();
    requestAnimationFrame(() => input?.setSelection(at, at));
  };
  useEffect(() => {
    const f = focusNext.current;
    if (!f) return;
    focusNext.current = null;
    focusAt(f.line, f.col);
  });

  const edit = (next: string, focus?: { line: number; col: number }) => {
    touch();
    focusNext.current = focus ?? null;
    setContent(next);
  };

  /** Typing in a block. When typing changes what line `line` is (`- ` makes a bullet, `- [ ] ` an item), its field is replaced, so the cursor follows it. */
  const editLine = (next: string, line: number, was: Block['kind']) => {
    const now = parseLines(next)[line];
    edit(next, now && kindOf(now) !== was ? { line, col: 0 } : undefined);
  };

  /** Typing in a run of plain lines: the line that changed is the first one that differs. */
  const typeText = (b: Extract<Block, { kind: 'text' }>, v: string) => {
    const old = b.text.split('\n');
    const now = v.split('\n');
    let i = 0;
    while (i < now.length && old[i] === now[i]) i++;
    editLine(replaceLines(content, b.start, old.length, v), b.start + i, 'text');
  };

  /** The checklist button: turns the cursor's line into an item or back. Without a cursor in the body, adds an item at the end. */
  const toggleChecklist = () => {
    const c = cursor.current;
    const b = c && list.find((x) => x.start === c.start);
    if (!c || !b) {
      const base = !content || content.endsWith('\n') ? content : `${content}\n`;
      return edit(`${base}- [ ] `, { line: base.split('\n').length - 1, col: 0 });
    }
    const before = b.text.slice(0, c.offset);
    const line = b.kind !== 'text' ? b.start : b.start + before.split('\n').length - 1;
    const col = b.kind !== 'text' ? c.offset : c.offset - before.lastIndexOf('\n') - 1;
    // An item turning back into text keeps its indentation, which pushes the cursor right. A bullet keeps its text as an item.
    const indent = b.kind === 'item' ? b.marker.length - 6 : 0;
    edit(toggleLine(content, line), { line, col: col + indent });
  };

  /** Enter in an item or bullet starts the next one from the cursor; Enter in an empty one ends the list. */
  const enterItem = (b: Exclude<Block, { kind: 'text' }>) => {
    const col = cursor.current?.start === b.start ? cursor.current.offset : b.text.length;
    edit(splitItem(content, b.start, col), { line: b.text.trim() ? b.start + 1 : b.start, col: 0 });
  };

  /** Backspace in an empty item or bullet removes it and goes to the end of the line above. */
  const backspaceItem = (b: Exclude<Block, { kind: 'text' }>) => {
    if (b.text) return;
    if (b.start === 0) return edit(replaceLines(content, 0, 1, ''), { line: 0, col: 0 });
    edit(replaceLines(content, b.start, 1), { line: b.start - 1, col: parseLines(content)[b.start - 1].text.length });
  };

  const tick = (index: number) => {
    touch();
    setContent((c) => toggleItem(c, index));
  };

  const folderKnown = folderId == null || s.folders.some((f) => f.id === folderId);
  const folderName = s.folders.find((f) => f.id === folderId)?.name ?? 'No folder';
  // Checklist markers are not words.
  const words = parseLines(content)
    .map((l) => l.text)
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  const { done, total } = progress(content);

  let status = '';
  if (!editable) status = 'View only';
  else if (saveState === 'saving') status = 'Saving…';
  else if (saveState === 'failed') status = 'Not saved';
  else if (dirty) status = 'Edited';
  else if (noteId) status = 'Saved';

  return (
    <SafeAreaView style={styles.fill}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Header
          left={<SoftIconButton flat icon="arrow-back" label="Back" onPress={() => router.back()} />}
          title={
            <Pressable
              accessibilityRole={saveState === 'failed' ? 'button' : 'text'}
              accessibilityLiveRegion="polite"
              accessibilityLabel={saveState === 'failed' ? 'Not saved. Retry' : status}
              disabled={saveState !== 'failed'}
              onPress={() => {
                setSaveState('idle');
                save();
              }}
              style={styles.status}
            >
              {loadingNote || saveState === 'saving' ? <ActivityIndicator size="small" color={t.muted} /> : null}
              {saveState === 'failed' ? <Icon name="sync-problem" size={18} color={t.error} /> : null}
              {status === 'Saved' ? <Icon name="cloud-done" size={18} color={t.success} /> : null}
              <T variant="small" muted style={saveState === 'failed' ? { color: t.error } : undefined}>
                {saveState === 'failed' ? 'Not saved · Retry' : status}
              </T>
            </Pressable>
          }
          right={
            <View style={styles.actions}>
              {editable ? (
                <SoftIconButton
                  flat
                  icon={mode === 'edit' ? 'checklist' : 'edit'}
                  label={mode === 'edit' ? 'Reading view' : 'Edit text'}
                  onPress={() => setMode(mode === 'edit' ? 'read' : 'edit')}
                />
              ) : null}
              {isOwner && editable ? (
                <SoftIconButton flat icon="push-pin" label={pinned ? 'Unpin' : 'Pin to top'} color={pinned ? t.pin : undefined} onPress={togglePin} />
              ) : null}
              <SoftIconButton flat icon="more-vert" label="More" onPress={showMenu} />
            </View>
          }
        />
        {note && isShared(note) ? <Banner icon="group" text={`Shared by ${note.ownerName}  ·  ${canEdit(note) ? 'Can edit' : 'View only'}`} /> : null}
        {start && params.draft ? <Banner icon="restore" text="Restored the note you were writing when you were signed out." /> : null}

        {mode === 'edit' ? (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
            <TextInput
              value={title}
              onChangeText={(v) => {
                touch();
                setTitle(v);
              }}
              onFocus={() => (cursor.current = null)}
              editable={editable}
              maxLength={200}
              placeholder="Title"
              placeholderTextColor={t.muted}
              accessibilityLabel="Title"
              autoCapitalize="sentences"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => focusAt(0, 0)}
              style={[styles.title, { color: t.text }]}
            />
            <View style={styles.blocks}>
              {list.map((b, i) => {
                const k = blockKey(b);
                const ref = (r: TextInput | null) => {
                  if (r) inputs.current.set(k, r);
                  else inputs.current.delete(k);
                };
                const track = (offset: number) => (cursor.current = { start: b.start, offset });
                return b.kind === 'text' ? (
                  <TextInput
                    key={k}
                    ref={ref}
                    value={b.text}
                    onChangeText={(v) => typeText(b, v)}
                    onSelectionChange={(e) => track(e.nativeEvent.selection.start)}
                    editable={editable}
                    multiline
                    placeholder={list.length === 1 ? 'Start writing' : undefined}
                    placeholderTextColor={t.muted}
                    accessibilityLabel="Note text"
                    autoCapitalize="sentences"
                    textAlignVertical="top"
                    // The last field takes the empty space below, so a tap there lands in it.
                    style={[styles.body, { color: t.text }, i === list.length - 1 && styles.grow]}
                  />
                ) : (
                  <View key={k} style={b.kind === 'item' ? styles.item : styles.bulletRow}>
                    {b.kind === 'item' ? (
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: b.check }}
                        accessibilityLabel={b.text || 'Empty item'}
                        hitSlop={11}
                        onPress={() => tick(b.start)}
                      >
                        <SoftSurface inset={b.check} radius={10} shadow="pill" style={styles.box}>
                          {b.check ? <Icon name="check" size={18} color={t.success} /> : null}
                        </SoftSurface>
                      </Pressable>
                    ) : (
                      <T style={[styles.dot, { color: t.muted }]}>•</T>
                    )}
                    <TextInput
                      ref={ref}
                      value={b.text}
                      onChangeText={(v) => editLine(replaceLines(content, b.start, 1, b.marker + v.replace(/\n/g, ' ')), b.start, b.kind)}
                      onSelectionChange={(e) => track(e.nativeEvent.selection.start)}
                      onKeyPress={(e) => e.nativeEvent.key === 'Backspace' && backspaceItem(b)}
                      onSubmitEditing={() => enterItem(b)}
                      submitBehavior="submit"
                      multiline
                      editable={editable}
                      placeholder={b.kind === 'item' ? 'List item' : 'Bullet'}
                      placeholderTextColor={t.muted}
                      accessibilityLabel={b.kind === 'item' ? 'Checklist item' : 'Bullet'}
                      autoCapitalize="sentences"
                      style={[styles.itemText, { color: b.kind === 'item' && b.check ? t.muted : t.text }, b.kind === 'item' && b.check && styles.done]}
                    />
                  </View>
                );
              })}
            </View>
          </ScrollView>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.page}>
            <T selectable style={[styles.title, { color: t.text }]}>{title.trim() || 'Untitled'}</T>
            {total > 0 ? (
              <View style={styles.progress} accessible accessibilityLabel={`${done} of ${total} done`}>
                <Meter value={done / total} size={22} />
                <T variant="small" muted>{done === total ? 'All done' : `${done} of ${total} done`}</T>
              </View>
            ) : null}
            <View style={styles.lines}>
              {parseLines(content).map((line, i) =>
                line.bullet ? (
                  <View key={i} style={styles.bulletRow}>
                    <T style={[styles.dot, { color: t.muted }]}>•</T>
                    <T selectable style={[styles.readLine, styles.fill]}>{line.text}</T>
                  </View>
                ) : line.check === null ? (
                  <T key={i} selectable style={styles.readLine}>{line.text || ' '}</T>
                ) : (
                  <SoftSurface
                    key={i}
                    flat
                    role="checkbox"
                    checked={line.check}
                    label={line.text}
                    radius={16}
                    onPress={editable ? () => tick(i) : undefined}
                    style={styles.item}
                  >
                    <SoftSurface inset={line.check} radius={10} shadow="pill" style={styles.box}>
                      {line.check ? <Icon name="check" size={18} color={t.success} /> : null}
                    </SoftSurface>
                    <T style={[styles.fill, line.check ? { color: t.muted, textDecorationLine: 'line-through' } : undefined]}>{line.text}</T>
                  </SoftSurface>
                ),
              )}
            </View>
          </ScrollView>
        )}

        {/* Rides above the keyboard. Only the owner can file a note, and only once the folder list is known. */}
        {editable ? (
          <View style={[styles.toolbar, { borderTopColor: t.border }]}>
            {isOwner && s.folders.length > 0 && folderKnown ? (
              <SoftSurface flat radius={16} label={`Folder: ${folderName}. Change folder`} onPress={loadingNote ? undefined : pickFolder} style={styles.folder}>
                <Icon name="folder-open" size={20} />
                <T numberOfLines={1} style={styles.shrink}>{folderName}</T>
              </SoftSurface>
            ) : (
              <View style={styles.fill} />
            )}
            <T variant="small" muted style={styles.count}>
              {words === 1 ? '1 word' : `${words} words`}
              {words >= 200 ? ` · ${Math.round(words / 200)} min read` : ''}
            </T>
            {mode === 'edit' ? <SoftIconButton flat icon="add-task" label="Checklist item" onPress={toggleChecklist} /> : null}
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {sharing && noteId ? <ShareDialog noteId={noteId} onClose={() => setSharing(false)} /> : null}
    </SafeAreaView>
  );
}

const permissionLabel = (p: Permission) => (p === 'EDIT' ? 'Can edit' : 'Can view');

/** Share by email (or user ID), and see, change or remove who has access. */
function ShareDialog({ noteId, onClose }: { noteId: string; onClose: () => void }) {
  const t = useTheme();
  const { toast, pick } = useOverlay();
  const input = useRef<TextInput>(null);
  const [who, setWho] = useState('');
  const [permission, setPermission] = useState<Permission>('VIEW');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<Share[] | null>(null);

  const load = useCallback(() => {
    session.api.getShares(noteId).then(setPeople, () => setPeople([]));
  }, [noteId]);
  useEffect(load, [load]);

  const submit = async () => {
    const value = who.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) && !/^[0-9a-f-]{36}$/i.test(value)) return setError('Enter an email address or a user ID');
    setBusy(true);
    try {
      await session.api.shareNote(noteId, value, permission);
      toast(`Shared with ${value}`);
      setWho('');
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const change = async (person: Share) => {
    const choice = await pick({
      title: person.name?.trim() || person.email,
      options: [
        { key: 'VIEW', label: 'Can view', icon: person.permission === 'VIEW' ? 'check-circle' : 'radio-button-unchecked', active: person.permission === 'VIEW' },
        { key: 'EDIT', label: 'Can edit', icon: person.permission === 'EDIT' ? 'check-circle' : 'radio-button-unchecked', active: person.permission === 'EDIT' },
        { key: 'remove', label: 'Remove access', icon: 'person-remove' },
      ],
    });
    try {
      if (choice === 'remove') {
        await session.api.revokeShare(noteId, person.userId);
        toast('Access removed');
      } else if ((choice === 'VIEW' || choice === 'EDIT') && choice !== person.permission) {
        await session.api.shareNote(noteId, person.userId, choice);
      } else return;
      load();
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <Dialog
      title="Share note"
      onClose={onClose}
      focus={input}
      actions={[
        { label: 'Done', onPress: onClose },
        { label: busy ? 'Sharing…' : 'Share', onPress: busy ? () => {} : submit },
      ]}
    >
      <SoftField
        label="Email or user ID"
        ref={input}
        value={who}
        onChangeText={(v) => {
          setWho(v);
          setError(null);
        }}
        error={error}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={submit}
      />
      {/* Wraps: at a large system font the second chip drops to the next line. */}
      <View style={styles.chips}>
        <SoftChip label="Can view" icon="visibility" selected={permission === 'VIEW'} onPress={() => setPermission('VIEW')} />
        <SoftChip label="Can edit" icon="edit" selected={permission === 'EDIT'} onPress={() => setPermission('EDIT')} />
      </View>
      <T variant="label" muted style={styles.peopleLabel}>People with access</T>
      {people == null ? (
        <ActivityIndicator color={t.primary} accessibilityLabel="Loading people" />
      ) : people.length === 0 ? (
        <T muted>Only you.</T>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} style={styles.people}>
          {people.map((p) => (
            <SoftSurface key={p.userId} flat radius={16} label={`${p.name?.trim() || p.email}, ${permissionLabel(p.permission)}. Change`} onPress={() => change(p)} style={styles.person}>
              <SoftSurface radius={18} shadow="pill" style={styles.avatar}>
                <T variant="label">{[...(p.name?.trim() || p.email)][0]?.toUpperCase()}</T>
              </SoftSurface>
              <View style={styles.fill}>
                <T numberOfLines={1}>{p.name?.trim() || p.email}</T>
                {p.name?.trim() ? <T variant="small" muted numberOfLines={1}>{p.email}</T> : null}
              </View>
              <T variant="small" muted>{permissionLabel(p.permission)}</T>
            </SoftSurface>
          ))}
        </ScrollView>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  actions: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  page: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  title: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, paddingVertical: 4 },
  blocks: { flexGrow: 1, marginTop: 12 },
  grow: { flexGrow: 1 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 26, paddingVertical: 0 },
  itemText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, paddingVertical: 0 },
  done: { textDecorationLine: 'line-through' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  lines: { marginTop: 12, gap: 2 },
  readLine: { fontSize: 16, lineHeight: 26 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 4 },
  box: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  // The dot takes the checkbox's column, so bullet and item text line up.
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 4, paddingVertical: 2 },
  dot: { width: 26, textAlign: 'center', fontSize: 18, lineHeight: 24 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, flexShrink: 1 },
  count: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  peopleLabel: { marginTop: 20, marginBottom: 8 },
  people: { maxHeight: 220 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 4 },
  avatar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});

import { createContext, type ReactNode, type RefObject, useContext, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, type TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type IconName, LinkButton, SheetRow, SoftField, T } from './soft';
import { useTheme } from './theme';

type PromptOptions = {
  title: string;
  label: string;
  initial?: string;
  maxLength?: number;
  action?: string;
  secure?: boolean;
  message?: string;
  destructive?: boolean;
};
type ConfirmOptions = { title: string; message: string; action: string; destructive?: boolean };
type PickOptions = { title: string; options: { key: string; label: string; icon: IconName; active?: boolean }[] };

type ToastAction = { label: string; onPress: () => void };

type Overlay = {
  /** A snackbar. With an `action` (Undo) it stays a little longer. */
  toast(text: string, action?: ToastAction): void;
  /** One line of text: trimmed (raw when `secure`), or null when cancelled. */
  prompt(o: PromptOptions): Promise<string | null>;
  confirm(o: ConfirmOptions): Promise<boolean>;
  /** A bottom sheet of choices. Resolves to the chosen key, or null when dismissed. */
  pick(o: PickOptions): Promise<string | null>;
};

type Open =
  | { kind: 'prompt'; o: PromptOptions; resolve: (v: string | null) => void }
  | { kind: 'confirm'; o: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'pick'; o: PickOptions; resolve: (v: string | null) => void };

const Ctx = createContext<Overlay | null>(null);
export const useOverlay = () => useContext(Ctx)!;

/** Snackbar, dialogs and bottom sheets, opened imperatively with `useOverlay()`. */
export function OverlayProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const t = useTheme();
  const [message, setMessage] = useState<{ text: string; action?: ToastAction } | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const overlay = useMemo<Overlay>(
    () => ({
      toast(text, action) {
        clearTimeout(timer.current);
        setMessage({ text, action });
        AccessibilityInfo.announceForAccessibility(action ? `${text}. ${action.label} available.` : text);
        timer.current = setTimeout(() => setMessage(null), action ? 6000 : 4000);
      },
      prompt: (o) => new Promise((resolve) => setOpen({ kind: 'prompt', o, resolve })),
      confirm: (o) => new Promise((resolve) => setOpen({ kind: 'confirm', o, resolve })),
      pick: (o) => new Promise((resolve) => setOpen({ kind: 'pick', o, resolve })),
    }),
    [],
  );

  const close = (value: unknown) => {
    (open?.resolve as ((v: unknown) => void) | undefined)?.(value);
    setOpen(null);
  };

  return (
    <Ctx.Provider value={overlay}>
      {children}
      {message ? (
        <View pointerEvents="box-none" style={[styles.toastWrap, { bottom: insets.bottom + 152 }]}>
          <View accessibilityLiveRegion="polite" style={[styles.toast, { backgroundColor: t.primary, boxShadow: t.primaryShadow }]}>
            <T style={[styles.toastText, { color: t.onPrimary }]}>{message.text}</T>
            {message.action ? (
              <LinkButton
                label={message.action.label}
                color={t.onPrimary}
                onPress={() => {
                  clearTimeout(timer.current);
                  setMessage(null);
                  message.action!.onPress();
                }}
              />
            ) : null}
          </View>
        </View>
      ) : null}
      {open?.kind === 'prompt' ? <PromptDialog o={open.o} close={(v) => close(v)} /> : null}
      {open?.kind === 'confirm' ? (
        <Dialog
          title={open.o.title}
          onClose={() => close(false)}
          actions={[
            { label: 'Cancel', onPress: () => close(false) },
            { label: open.o.action, onPress: () => close(true), destructive: open.o.destructive },
          ]}
        >
          <T variant="bodyLarge">{open.o.message}</T>
        </Dialog>
      ) : null}
      {open?.kind === 'pick' ? (
        <Sheet title={open.o.title} onClose={() => close(null)}>
          {open.o.options.map((opt) => (
            <SheetRow key={opt.key} icon={opt.icon} label={opt.label} active={opt.active} onPress={() => close(opt.key)} />
          ))}
        </Sheet>
      ) : null}
    </Ctx.Provider>
  );
}

function PromptDialog({ o, close }: { o: PromptOptions; close: (v: string | null) => void }) {
  const [text, setText] = useState(o.initial ?? '');
  const input = useRef<TextInput>(null);
  const submit = () => {
    const value = o.secure ? text : text.trim();
    if (value) close(value);
  };
  return (
    <Dialog
      title={o.title}
      onClose={() => close(null)}
      focus={input}
      actions={[
        { label: 'Cancel', onPress: () => close(null) },
        { label: o.action ?? 'Save', onPress: submit, destructive: o.destructive },
      ]}
    >
      {o.message ? <T variant="bodyLarge" style={styles.gap}>{o.message}</T> : null}
      <SoftField
        label={o.label}
        value={text}
        onChangeText={setText}
        ref={input}
        secureTextEntry={o.secure}
        maxLength={o.maxLength ?? 100}
        onSubmitEditing={submit}
      />
    </Dialog>
  );
}

/**
 * A centered card with a title and a row of text actions. Back or a tap outside calls `onClose`.
 * `focus` gets the keyboard once the dialog is on screen: `autoFocus` inside an Android Modal focuses the field
 * before the dialog window exists, so the keyboard never opens.
 */
export function Dialog({
  title,
  onClose,
  actions,
  focus,
  children,
}: {
  title: string;
  onClose: () => void;
  actions: { label: string; onPress: () => void; destructive?: boolean }[];
  focus?: RefObject<TextInput | null>;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      onShow={() => focus?.current?.focus()}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close dialog" />
        <View
          accessibilityViewIsModal
          style={[styles.dialog, { backgroundColor: t.surface, borderColor: t.border }]}
        >
          <T variant="titleLarge" accessibilityRole="header" style={styles.gap}>{title}</T>
          {children}
          <View style={styles.actions}>
            {actions.map((a) => (
              <LinkButton key={a.label} label={a.label} onPress={a.onPress} color={a.destructive ? t.error : undefined} />
            ))}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A bottom sheet with a title. Back or a tap above it calls `onClose`. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: t.surface, paddingBottom: insets.bottom + 16 }]}>
          <View style={[styles.handle, { backgroundColor: t.muted }]} />
          <T variant="title" accessibilityRole="header" style={styles.sheetTitle}>{title}</T>
          <ScrollView showsVerticalScrollIndicator={false}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  gap: { marginBottom: 16 },
  // Sits above the tab bar and the floating + button (bottom offset set inline with the safe area).
  toastWrap: { position: 'absolute', left: 16, right: 16 },
  toast: { borderRadius: 18, paddingLeft: 16, paddingRight: 4, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  toastText: { flex: 1, paddingVertical: 14 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.35)' },
  dialog: { borderRadius: 30, borderWidth: 1, padding: 24, paddingBottom: 12, maxWidth: 480, width: '100%', alignSelf: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 16, gap: 4 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, maxHeight: '80%' },
  handle: { width: 32, height: 4, borderRadius: 2, opacity: 0.4, alignSelf: 'center', marginVertical: 16 },
  sheetTitle: { marginHorizontal: 4, marginBottom: 12 },
});

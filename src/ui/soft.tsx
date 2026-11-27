import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { type ComponentProps, type ReactNode, type Ref, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextProps,
  View,
  type ViewStyle,
} from 'react-native';

import { useTheme } from './theme';

export type IconName = ComponentProps<typeof MaterialIcons>['name'];

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  // Decorative: the control around an icon carries the label.
  return <MaterialIcons name={name} size={size} color={color ?? t.text} accessible={false} importantForAccessibility="no" />;
}

const type = StyleSheet.create({
  body: { fontSize: 14, lineHeight: 20 },
  bodyLarge: { fontSize: 16, lineHeight: 24 },
  small: { fontSize: 12, lineHeight: 16 },
  label: { fontSize: 14, fontWeight: '500' },
  title: { fontSize: 16, fontWeight: '600' },
  titleLarge: { fontSize: 22 },
  headline: { fontSize: 28, fontWeight: '700' },
});

/** Text in the theme's color. */
export function T({ variant = 'body', muted, style, ...props }: TextProps & { variant?: keyof typeof type; muted?: boolean }) {
  const t = useTheme();
  return <Text style={[type[variant], { color: muted ? t.muted : t.text }, style]} {...props} />;
}

type SurfaceProps = {
  children?: ReactNode;
  onPress?: () => void;
  /** Rests pressed in (fields, selected chips). */
  inset?: boolean;
  /** Draws nothing at rest and sinks in while held or when `inset`. For rows and tabs on another soft surface. */
  flat?: boolean;
  /** Filled with the accent color, like the web's `.btn.primary`. */
  primary?: boolean;
  radius?: number;
  /** Outer shadow when raised; defaults to `raised`. */
  shadow?: 'raised' | 'pill';
  borderColor?: string;
  /** Focus ring, for a field inside that holds focus. */
  ring?: boolean;
  style?: ViewStyle | ViewStyle[];
  label?: string;
  role?: 'button' | 'checkbox' | 'tab';
  selected?: boolean;
  checked?: boolean;
  disabled?: boolean;
};

/** A soft surface. Raised by default and pressed in while held when `onPress` is set. */
export function SoftSurface(p: SurfaceProps) {
  const t = useTheme();
  const { radius = 18 } = p;
  const look = (held: boolean): ViewStyle[] => {
    const sunk = p.inset || (held && !p.primary);
    const flatNow = p.flat && !sunk;
    return [
      {
        borderRadius: radius,
        borderWidth: 1,
        borderColor: flatNow ? 'transparent' : (p.borderColor ?? t.border),
        backgroundColor: p.primary ? t.primary : p.inset ? t.chipActive : flatNow ? 'transparent' : t.surface,
        // A held primary button keeps its fill and drops its shadow: the light inset rim would glow on the accent.
        boxShadow: sunk ? (held ? t.pressed : t.inset) : flatNow || (p.primary && held) ? undefined : p.primary ? t.primaryShadow : t[p.shadow ?? 'raised'],
        transform: [{ translateY: held ? 1 : 0 }], // The web nudges a pressed button down 1px.
      },
      p.ring ? { outlineColor: t.primary, outlineWidth: 2, outlineStyle: 'solid' } : {},
      ...(Array.isArray(p.style) ? p.style : [p.style ?? {}]),
    ];
  };
  if (!p.onPress) return <View style={look(false)}>{p.children}</View>;
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole={p.role ?? 'button'}
      accessibilityLabel={p.label}
      accessibilityState={{ selected: p.selected, checked: p.checked, disabled: p.disabled }}
      style={({ pressed }) => look(pressed)}
    >
      {p.children}
    </Pressable>
  );
}

/** A text field in a pit: outlined at 3:1 and ringed while focused. Label above, helper or error below. */
export function SoftField({
  label,
  error,
  helper,
  left,
  right,
  ref,
  ...input
}: TextInputProps & { label?: string; error?: string | null; helper?: string; left?: ReactNode; right?: ReactNode; ref?: Ref<TextInput> }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View>
      {label ? <T variant="label" muted style={styles.fieldLabel}>{label}</T> : null}
      <SoftSurface inset radius={14} borderColor={t.fieldBorder} ring={focused} style={styles.fieldRow}>
        {left}
        <TextInput
          ref={ref}
          placeholderTextColor={t.muted}
          accessibilityLabel={label}
          {...input}
          style={[styles.input, { color: t.text }, input.style]}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
        />
        {right}
      </SoftSurface>
      {error || helper ? (
        <T variant="small" style={[styles.fieldNote, error ? { color: t.error } : { color: t.muted }]}>
          {error || helper}
        </T>
      ) : null}
    </View>
  );
}

/** Square soft icon button, 48dp. Dimmed when `onPress` is missing. `flat` for headers. */
export function SoftIconButton({ icon, label, onPress, flat }: { icon: IconName; label: string; onPress?: () => void; flat?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ opacity: onPress ? 1 : 0.45 }}>
      <SoftSurface onPress={onPress ?? (() => {})} disabled={!onPress} flat={flat} radius={14} label={label} style={styles.iconButton}>
        <Icon name={icon} color={t.muted} />
      </SoftSurface>
    </View>
  );
}

/** Soft button: the filled accent button, or a raised surface. Inert when `onPress` is missing; `busy` shows a spinner. */
export function SoftButton({
  label,
  onPress,
  primary = true,
  busy,
  compact,
}: {
  label: string;
  onPress?: () => void;
  primary?: boolean;
  busy?: boolean;
  compact?: boolean;
}) {
  const t = useTheme();
  const color = primary ? t.onPrimary : t.text;
  return (
    <View style={{ opacity: onPress ? 1 : 0.5 }}>
      <SoftSurface
        primary={primary}
        radius={compact ? 12 : 14}
        onPress={onPress ?? (() => {})}
        disabled={!onPress}
        label={label}
        style={[styles.button, { minHeight: compact ? 44 : 52, paddingHorizontal: compact ? 16 : 20 }]}
      >
        {busy ? <ActivityIndicator color={color} /> : <T variant="label" style={{ color, fontWeight: '600' }}>{label}</T>}
      </SoftSurface>
    </View>
  );
}

/** Text-only button for secondary actions. */
export function LinkButton({ label, onPress, color }: { label: string; onPress?: () => void; color?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" style={[styles.link, { opacity: onPress ? 1 : 0.5 }]}>
      <T variant="label" style={{ color: color ?? t.primary }}>{label}</T>
    </Pressable>
  );
}

/** Round floating action button in the accent color, bottom right. */
export function SoftFab({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.fab}>
      <SoftSurface
        primary
        radius={28}
        label={label}
        style={styles.fabInner}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress();
        }}
      >
        <Icon name={icon} color={t.onPrimary} />
      </SoftSurface>
    </View>
  );
}

/** A toggle chip: flat when off, pressed in when selected. */
export function SoftChip({ label, selected, onPress, icon }: { label: string; selected: boolean; onPress: () => void; icon?: IconName }) {
  const lead = icon ?? (selected ? 'check' : undefined);
  return (
    <SoftSurface
      inset={selected}
      flat={!selected}
      selected={selected}
      radius={12}
      style={styles.chip}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
    >
      {lead ? <Icon name={lead} size={18} /> : null}
      <T variant="label">{label}</T>
    </SoftSurface>
  );
}

/** A checkbox row. The box sits raised when off and pressed in with a tick when on. */
export function SoftCheck({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <SoftSurface flat role="checkbox" checked={value} label={label} radius={14} style={styles.check} onPress={() => onChange(!value)}>
      <SoftSurface inset={value} radius={8} shadow="pill" style={styles.checkBox}>
        {value ? <Icon name="check" size={18} /> : null}
      </SoftSurface>
      <T style={styles.flex}>{label}</T>
    </SoftSurface>
  );
}

/** A row in a bottom sheet. The active one rests pressed in. */
export function SheetRow({ icon, label, active, onPress }: { icon: IconName; label: string; active?: boolean; onPress: () => void }) {
  return (
    <SoftSurface flat={!active} inset={active} selected={active} radius={14} style={styles.sheetRow} onPress={onPress}>
      <Icon name={icon} />
      <T variant="bodyLarge" style={styles.flex}>{label}</T>
    </SoftSurface>
  );
}

/** Stands in for a note card while the first page loads. */
export function Skeleton() {
  const t = useTheme();
  const bar = (width: `${number}%`, height: number) => (
    <View style={{ width, height, borderRadius: 6, backgroundColor: t.text, opacity: 0.1 }} />
  );
  return (
    <SoftSurface style={styles.skeleton}>
      {bar('50%', 16)}
      {bar('100%', 12)}
      {bar('80%', 12)}
    </SoftSurface>
  );
}

/** The ScaleLab mark: a raised plate with a note icon. */
export function AppMark({ size = 72 }: { size?: number }) {
  return (
    <SoftSurface radius={size * 0.3} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="sticky-note-2" size={size * 0.5} />
    </SoftSurface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fieldLabel: { marginBottom: 6, marginLeft: 4 },
  fieldRow: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, fontSize: 16, paddingHorizontal: 16, paddingVertical: 14, minHeight: 50 },
  fieldNote: { marginTop: 6, marginLeft: 4 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  button: { alignItems: 'center', justifyContent: 'center' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  fab: { position: 'absolute', right: 16, bottom: 16 },
  fabInner: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  check: { minHeight: 52, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
  checkBox: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  sheetRow: { minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 8 },
  skeleton: { padding: 16, gap: 10 },
});

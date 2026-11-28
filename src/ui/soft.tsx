import MaterialIcons from '@expo/vector-icons/MaterialIcons';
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

import { fonts, useTheme } from './theme';

export type IconName = ComponentProps<typeof MaterialIcons>['name'];

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  // Decorative: the control around an icon carries the label.
  return <MaterialIcons name={name} size={size} color={color ?? t.text} accessible={false} importantForAccessibility="no" />;
}

const type = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyLarge: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  title: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, letterSpacing: -0.1 },
  titleLarge: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  headline: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  /** Big numbers on stat tiles. */
  display: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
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
  onLongPress?: () => void;
  /** Named actions for screen readers, mirroring swipe and long-press actions. */
  actions?: { name: string; label: string; run: () => void }[];
};

/** A soft surface. Raised by default and pressed in while held when `onPress` is set. */
export function SoftSurface(p: SurfaceProps) {
  const t = useTheme();
  const { radius = 24 } = p;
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
        // No shadow is `[]`, not undefined: Android keeps drawing the old shadow when the prop goes away (a deselected tab kept its pit).
        boxShadow: sunk ? (held ? t.pressed : t.inset) : flatNow || (p.primary && held) ? [] : p.primary ? t.primaryShadow : t[p.shadow ?? 'raised'],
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
      onLongPress={p.onLongPress}
      accessibilityActions={p.actions?.map(({ name, label }) => ({ name, label }))}
      onAccessibilityAction={(e) => p.actions?.find((a) => a.name === e.nativeEvent.actionName)?.run()}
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
      <SoftSurface inset radius={18} borderColor={t.fieldBorder} ring={focused} style={styles.fieldRow}>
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
export function SoftIconButton({
  icon,
  label,
  onPress,
  flat,
  color,
  badge = 0,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  flat?: boolean;
  color?: string;
  /** Unread count drawn over the corner. */
  badge?: number;
}) {
  const t = useTheme();
  return (
    <View style={{ opacity: onPress ? 1 : 0.45 }}>
      <SoftSurface
        onPress={onPress ?? (() => {})}
        disabled={!onPress}
        flat={flat}
        radius={18}
        label={badge > 0 ? `${label}, ${badge} unread` : label}
        style={styles.iconButton}
      >
        <Icon name={icon} color={color ?? t.muted} />
      </SoftSurface>
      <Badge count={badge} />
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
        radius={compact ? 16 : 18}
        onPress={onPress ?? (() => {})}
        disabled={!onPress}
        label={label}
        style={[styles.button, { minHeight: compact ? 44 : 52, paddingHorizontal: compact ? 16 : 20 }]}
      >
        {busy ? <ActivityIndicator color={color} /> : <T variant="label" style={{ color, fontFamily: fonts.semibold }}>{label}</T>}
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
        onPress={onPress}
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
      radius={16}
      style={styles.chip}
      onPress={onPress}
    >
      {lead ? <Icon name={lead} size={18} /> : null}
      <T variant="label">{label}</T>
    </SoftSurface>
  );
}

/** A checkbox row. The box sits raised when off and pressed in with a tick when on. */
export function SoftCheck({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <SoftSurface flat role="checkbox" checked={value} label={label} radius={18} style={styles.check} onPress={() => onChange(!value)}>
      <SoftSurface inset={value} radius={10} shadow="pill" style={styles.checkBox}>
        {value ? <Icon name="check" size={18} /> : null}
      </SoftSurface>
      <T style={styles.flex}>{label}</T>
    </SoftSurface>
  );
}

/** A row in a bottom sheet. The active one rests pressed in. */
export function SheetRow({ icon, label, active, onPress }: { icon: IconName; label: string; active?: boolean; onPress: () => void }) {
  return (
    <SoftSurface flat={!active} inset={active} selected={active} radius={18} style={styles.sheetRow} onPress={onPress}>
      <Icon name={icon} />
      <T variant="bodyLarge" style={styles.flex}>{label}</T>
    </SoftSurface>
  );
}

/** Unread count over the corner of an icon button. Hidden at zero. */
export function Badge({ count }: { count: number }) {
  const t = useTheme();
  if (count <= 0) return null;
  return (
    <View pointerEvents="none" style={[styles.badge, { backgroundColor: t.error, borderColor: t.surface }]}>
      <Text style={[styles.badgeText, { color: t.surface }]} maxFontSizeMultiplier={1.2}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

/**
 * A progress ring, 0 to 1, filled clockwise from the top. No SVG: two colored border sides make a half ring
 * (each side covers 90°), and each half of the box clips one half ring that turns into view.
 */
export function Meter({ value, size = 20 }: { value: number; size?: number }) {
  const t = useTheme();
  const deg = Math.min(1, Math.max(0, value)) * 360;
  const ring: ViewStyle = { position: 'absolute', top: 0, width: size, height: size, borderRadius: size / 2, borderWidth: 3 };
  const arc = (sides: ViewStyle, turn: number): ViewStyle => ({
    ...ring,
    borderColor: 'transparent',
    ...sides,
    transform: [{ rotate: `${45 + turn}deg` }],
  });
  return (
    <View style={{ width: size, height: size }}>
      {/* A full track in the fill color hides the hairline seam where the halves meet at 100%. */}
      <View style={[ring, { left: 0, borderColor: deg >= 360 ? t.success : t.divider }]} />
      {deg > 0 ? (
        <View style={[styles.half, { left: size / 2, width: size / 2, height: size }]}>
          <View style={[arc({ borderLeftColor: t.success, borderBottomColor: t.success }, Math.min(deg, 180)), { left: -size / 2 }]} />
        </View>
      ) : null}
      {deg > 180 ? (
        <View style={[styles.half, { left: 0, width: size / 2, height: size }]}>
          <View style={[arc({ borderTopColor: t.success, borderRightColor: t.success }, deg - 180), { left: 0 }]} />
        </View>
      ) : null}
    </View>
  );
}

/** Stands in for a note card while the first page loads. */
export function Skeleton() {
  const t = useTheme();
  const bar = (width: `${number}%`, height: number) => (
    <View style={{ width, height, borderRadius: 8, backgroundColor: t.text, opacity: 0.1 }} />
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
    <SoftSurface radius={size * 0.36} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="sticky-note-2" size={size * 0.5} />
    </SoftSurface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fieldLabel: { marginBottom: 6, marginLeft: 4 },
  fieldRow: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 16, paddingVertical: 14, minHeight: 50 },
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
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 20, height: 20, borderRadius: 10, borderWidth: 2, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 12, fontVariant: ['tabular-nums'] },
  half: { position: 'absolute', top: 0, overflow: 'hidden' },
});

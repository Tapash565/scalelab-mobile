import { useColorScheme } from 'react-native';

// Soft UI (neumorphism) values from scalelab `apps/web/src/styles/tokens.css`.
// Colors are the web's; shadows are scaled to about 70% so they suit a phone.
// Two values differ from the web so small text passes 4.5:1 on the soft surface: light muted text and light error red.
const light = {
  background: '#EDF0F4',
  surface: '#EDF0F4',
  chipActive: '#E8ECF1',
  border: 'rgba(116,129,146,0.16)',
  /** Outline of a text field: the soft border is too faint to mark where a field starts. This one is 3:1. */
  fieldBorder: '#7D8693',
  divider: '#D5DBE3',
  primary: '#303946',
  onPrimary: '#F7F9FC',
  text: '#202630',
  muted: '#5B6471',
  error: '#A94444',
  /** Status colors from the web's tokens, for icons and marks (3:1 on the surface), not body text. */
  success: '#39845D',
  pin: '#9B7130',
  raised: '4px 4px 9px rgba(163,174,190,0.38), -4px -4px 9px rgba(255,255,255,0.88)',
  inset: 'inset 2px 2px 5px rgba(163,174,190,0.34), inset -2px -2px 5px rgba(255,255,255,0.9)',
  pressed: 'inset 3px 3px 6px rgba(151,163,180,0.4), inset -3px -3px 6px rgba(255,255,255,0.92)',
  primaryShadow: '3px 4px 8px rgba(34,43,55,0.2)',
  pill: '2px 2px 6px rgba(163,174,190,0.24), -2px -2px 6px rgba(255,255,255,0.72)',
  navShadow: '0px -3px 10px rgba(163,174,190,0.38)',
};

export type Theme = typeof light;

const dark: Theme = {
  background: '#202020',
  surface: '#252525',
  chipActive: '#202020',
  border: 'rgba(7,10,15,0.2)',
  fieldBorder: '#7C7C7A',
  divider: '#383838',
  primary: '#D2D2CF',
  onPrimary: '#242424',
  text: '#E4E4E2',
  muted: '#A3A3A0',
  error: '#DF9292',
  success: '#86C29F',
  pin: '#D8B26E',
  raised: '4px 4px 8px rgba(0,0,0,0.28), -3px -3px 6px rgba(255,255,255,0.02)',
  inset: 'inset 2px 2px 5px rgba(0,0,0,0.26), inset -2px -2px 5px rgba(255,255,255,0.016)',
  pressed: 'inset 2px 2px 5px rgba(0,0,0,0.32), inset -2px -2px 5px rgba(255,255,255,0.02)',
  primaryShadow: '3px 4px 8px rgba(0,0,0,0.25)',
  pill: '2px 2px 6px rgba(0,0,0,0.2), -2px -2px 6px rgba(255,255,255,0.016)',
  navShadow: '0px -3px 10px rgba(0,0,0,0.28)',
};

/** Inter, loaded in the root layout. Set weight through the family: `fontWeight` would fall back to Roboto on Android. */
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const useTheme = () => (useColorScheme() === 'dark' ? dark : light);

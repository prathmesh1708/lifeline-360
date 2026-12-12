/**
 * Lifeline 360 design tokens, taken from the approved design canvas.
 * Teal + white lead; the pastels come from the logo petals and give every
 * service one colour across the app. Red is reserved for emergencies.
 */
export const colors = {
  teal: '#12877F',
  tealDark: '#075E58',
  tealDeep: '#06403C',
  tealSoft: '#D4EFE9',
  tealTint: '#E5F5F1',
  tealLine: '#9CCFC8',

  blue: '#2454D8',
  navy: '#172554',

  ink: '#172554',
  ink2: '#475569',
  muted: '#64748B',
  faint: '#94A3B8',

  bg: '#F4F8F7',
  surface: '#FFFFFF',
  surface2: '#F1F5F4',
  line: '#E2E8F0',
  lineStrong: '#CBD5E1',

  green: '#15966A',
  greenSoft: '#E3F6EE',
  greenText: '#0E6B4B',
  amber: '#C99A12',
  amberSoft: '#FFF6D9',
  amberText: '#7A5A00',
  red: '#D92D3A',
  redSoft: '#FDECEC',
  redText: '#A3212A',
  sky: '#2454D8',
  skySoft: '#E8F1FC',
  skyText: '#1E3F9E',
  purple: '#6D4FD8',
  purpleSoft: '#F0EBFF',
  white: '#FFFFFF',
};

export type ServiceKey =
  | 'doctor'
  | 'medicine'
  | 'nursing'
  | 'ambulance'
  | 'lab'
  | 'blood'
  | 'hospital'
  | 'membership';

/** One service, one colour: tint background, accent and readable text. */
export const service: Record<ServiceKey, { bg: string; fg: string; text: string; label: string }> = {
  doctor: { bg: '#E5F5F1', fg: '#12877F', text: '#06403C', label: 'Doctor' },
  medicine: { bg: '#E8F1FC', fg: '#2454D8', text: '#172554', label: 'Medicine' },
  nursing: { bg: '#F0EBFF', fg: '#6D4FD8', text: '#3A2A86', label: 'Nursing' },
  ambulance: { bg: '#FDECEC', fg: '#D92D3A', text: '#A3212A', label: 'Ambulance' },
  lab: { bg: '#E6EEFD', fg: '#2454D8', text: '#172554', label: 'Lab test' },
  blood: { bg: '#FDE8EF', fg: '#C62E57', text: '#9B1C47', label: 'Blood bank' },
  hospital: { bg: '#DEF0F4', fg: '#0E7C92', text: '#06485A', label: 'Hospital' },
  membership: { bg: '#FFF6D9', fg: '#C99A12', text: '#7A5A00', label: 'Membership' },
};

export const font = {
  regular: 'PlusJakartaSans-Regular',
  medium: 'PlusJakartaSans-Medium',
  semibold: 'PlusJakartaSans-SemiBold',
  bold: 'PlusJakartaSans-Bold',
  extrabold: 'PlusJakartaSans-ExtraBold',
};

export type FontWeight = keyof typeof font;

export const radius = { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 };

export const shadow = {
  card: { boxShadow: '0px 1px 2px rgba(23, 37, 84, 0.04), 0px 4px 14px rgba(23, 37, 84, 0.05)' },
  raised: { boxShadow: '0px 6px 20px rgba(23, 37, 84, 0.10)' },
  sheet: { boxShadow: '0px -6px 24px rgba(23, 37, 84, 0.10)' },
};

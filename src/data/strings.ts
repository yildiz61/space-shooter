/** UI strings (bilingual). Placeholder table — filled in with the final design. */
export const STRINGS = {
  de: {
    title: 'Space Shooter',
  },
  en: {
    title: 'Space Shooter',
  },
} as const satisfies Record<'de' | 'en', Record<string, string>>;

export type StringKey = keyof (typeof STRINGS)['en'];

export type Language = {
  label: string;
  englishLabel: string | null;
  code: string;
  contributors: string[];
};

export const DEFAULT_LANGUAGE: Language = {
  label: 'English',
  englishLabel: null,
  code: 'en',
  contributors: ['Pierre de la Martinière'],
};

export const NON_DEFAULT_LANGUAGES: Language[] = [];

export const ALL_LANGUAGES: Language[] = [DEFAULT_LANGUAGE];

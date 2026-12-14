import { i18n } from '@lingui/core';

import { messages as enMessages } from '../translations/en.po';

export async function loadTranslation(_language: string) {
  i18n.load('en', enMessages);
  i18n.activate('en');
}

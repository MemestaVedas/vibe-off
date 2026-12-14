import { createContext, useContext } from 'react';

export const SettingsSearchContext = createContext<string>('');

export function useSettingsSearch(): string {
  return useContext(SettingsSearchContext);
}

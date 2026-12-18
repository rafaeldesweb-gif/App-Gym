import type {ThemeId} from './types';

export const defaultTheme:ThemeId='void-purple';

export function applyAppTheme(theme:ThemeId|undefined) {
  document.documentElement.dataset.appTheme=theme??defaultTheme;
}

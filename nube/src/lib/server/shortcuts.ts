import { db } from './db/index.ts';
import { shortcutsScope } from './shortcuts-scope.ts';

export { ShortcutProblem, type Shortcut } from './shortcuts-scope.ts';

/** A person's shortcuts on the app's database (shortcuts-scope.ts). */
export const shortcuts = shortcutsScope(db);

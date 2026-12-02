import { db } from './db/index.ts';
import { familyOnlyScope, familyScope, userScope, wholeFamilyScope } from './family-scope.ts';

export { NoFamily, type Membership } from './family-scope.ts';

/** A family's rows, for the person asking (family-scope.ts). */
export const withFamily = familyScope(db);

/** A family's rows for its house, by its key: no person (family-scope.ts). */
export const asFamily = familyOnlyScope(db);

/** Everyone's rows of a family, for the clock's jobs only (family-scope.ts, #682). */
export const asWholeFamily = wholeFamilyScope(db);

/** A person's rows of no family (family-scope.ts). */
export const asUser = userScope(db);

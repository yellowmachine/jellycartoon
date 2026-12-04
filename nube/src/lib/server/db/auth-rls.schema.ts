import { sql } from 'drizzle-orm';
import { pgPolicy } from 'drizzle-orm/pg-core';
import { user } from './auth.schema.ts';
import {
	currentUser,
	familyLink,
	familyMember,
	invitation,
	serviceAdmin
} from './family.schema.ts';

/*
 * Who the app sees of the accounts (#682, 6b), linked here to Better Auth's `user`: its file is
 * made by its CLI (bun run auth:schema), which would leave a policy out. Only some columns of it
 * are the app's anyway (scripts/permisos.sql); these, only some rows:
 *
 * - the person asking (`app.user_id`): their settings, an invitation accepted with no family yet;
 * - whoever's membership is seen there, so their family's, as `family_member`'s own policies say
 *   (`app.family_id`): the family, its children, its house and satellites; another family's, as
 *   that family (a linked family's people, for calls: family-link-scope.ts);
 * - whoever made an invitation or a link between families that is seen there, or accepted it: who
 *   invites, on its page (by its token, before being of the family);
 * - the account of an invitation's email seen there: on its page, «enter» rather than «sign up»;
 * - the service's administrator's counts and «Última vez» (/admin).
 *
 * Never someone of another family, nor anyone without saying who asks. Changed the same way: a
 * name in Agenda, an email checked on joining.
 *
 * And Better Auth's own role, all of it, every command (signing up, deleting an account): the
 * policies of a table are every role's, and a command with none is refused. By its name, as
 * init-db.sh and the tests make it; BYPASSRLS would need a superuser.
 */
const seen = sql`${user.id} = ${currentUser}
	or exists (select 1 from ${familyMember} where ${familyMember.userId} = ${user.id})
	or exists (select 1 from ${invitation} where ${invitation.invitedBy} = ${user.id}
		or lower(${invitation.email}) = lower(${user.email}))
	or exists (select 1 from ${familyLink} where ${user.id} in (${familyLink.invitedBy}, ${familyLink.acceptedBy}))
	or ${serviceAdmin}`;

export const userBetterAuth = pgPolicy('user_better_auth', {
	for: 'all',
	using: sql`current_user = 'nube_auth'`,
	withCheck: sql`current_user = 'nube_auth'`
}).link(user);

export const userReads = pgPolicy('user_reads', { for: 'select', using: seen }).link(user);

export const userChanges = pgPolicy('user_changes', {
	for: 'update',
	using: seen,
	withCheck: seen
}).link(user);

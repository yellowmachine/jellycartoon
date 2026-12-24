import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description:
			"The database as the app's role (`nube_app`, scripts/init-db.sh): not its owner, so that Postgres' row-level security applies to it."
	},
	AUTH_DATABASE_URL: {
		description:
			"The database as Better Auth's role (`nube_auth`, scripts/init-db.sh): only for its tables, in the `auth` schema (sessions, passwords, tokens), which the app's role cannot read (#682)."
	},
	MIGRATE_DATABASE_URL: {
		description:
			"The database as its owner, who makes the tables: only for the migrations (scripts/migrate.ts). Without it, DATABASE_URL's.",
		schema: (value) => value || undefined
	},
	ORIGIN: {
		description: 'The app origin (base URL), e.g. `https://nube.example.com`.'
	},
	S3_ENDPOINT: {
		description:
			"The S3 storage of the families' files (receipts' photos, bills): the stack's own rustfs, `http://rustfs:9000` (compose.prod.yaml).",
		schema: (value) => value || undefined
	},
	S3_BUCKET: {
		description: 'Its bucket, made by the app if it is not there.',
		schema: (value) => value || 'nube'
	},
	S3_ACCESS_KEY_ID: {
		description: "The S3 storage's access key (rustfs' user, in compose.prod.yaml).",
		schema: (value) => value || undefined
	},
	S3_SECRET_ACCESS_KEY: {
		description: "The S3 storage's secret key.",
		schema: (value) => value || undefined
	},
	STORAGE_QUOTA_MB: {
		description:
			"How much each family may keep in the storage (#480), in MB: 1024 (1 GB) by default. The satellites' waiting phrases are not counted. A family's own is set in /admin.",
		schema: (value) => Number(value || 1024)
	},
	MAP_DIR: {
		description:
			"The road mode's map (#78): Spain's PMTiles and its style's fonts and icons, made with scripts/mapa.sh. Without it, the road mode goes without a map.",
		schema: (value) => value || '/data/mapa'
	},
	ROUTE_MAPS_DIR: {
		description:
			"Routes' maps cut for devices without coverage (#164), each family's in its folder: writable, unlike MAP_DIR.",
		schema: (value) => value || '/data/recorridos'
	},
	ADMIN_EMAIL: {
		description:
			"The service's administrator: the first family's (scripts/migrate.ts), and who is told by email of each family asking to come in (the landing page's «Pedir acceso»).",
		schema: (value) => value?.trim() || undefined
	},
	BACKUP_REPORT_TOKEN: {
		description:
			"What each night's copy of the VPS's apps (deploy/vps-backup.sh) shows to report how it went, for /admin: `openssl rand -hex 32`, the same in the VPS's /etc/vps-backup.env. Without it, no report is taken.",
		schema: (value) => value || undefined
	},
	BUNQ_SANDBOX: {
		description:
			"`true`: Dinero's bank (#502) talks to bunq's sandbox (https://public-api.sandbox.bunq.com) instead of the real bunq, with a sandbox user's API key, to try it out. Its calls come from any address, so they are not checked.",
		schema: (value) => value === 'true'
	},
	SMTP_HOST: {
		description:
			'The SMTP server the app sends its emails through (e.g. `smtp.protonmail.ch`). Without it, none is sent: only logged.',
		schema: (value) => value || undefined
	},
	SMTP_PORT: {
		description: 'Its port: 587 (STARTTLS) by default, 465 with SMTP_SECURE.',
		schema: (value) => Number(value || 587)
	},
	SMTP_SECURE: {
		description: '`true` for port 465 (SSL from the start); otherwise STARTTLS.',
		schema: (value) => value === 'true'
	},
	SMTP_USER: {
		description: 'The SMTP login, e.g. `no-reply@seilide.app`.',
		schema: (value) => value || undefined
	},
	SMTP_PASS: {
		description: "The SMTP password or token (Proton's SMTP token).",
		schema: (value) => value || undefined
	},
	EMAIL_FROM: {
		description: 'Who the emails come from, e.g. `Seilide <no-reply@seilide.app>`.',
		schema: (value) => value || 'Seilide <no-reply@seilide.app>'
	},
	PUBLIC_TURNSTILE_SITE_KEY: {
		description:
			"Cloudflare Turnstile's site key, against robots in the landing page's «Pedir acceso»: public, read when the app starts. Without it or the secret one, nothing is checked.",
		public: true,
		schema: (value) => value?.trim() || undefined
	},
	TURNSTILE_SECRET_KEY: {
		description: "Turnstile's secret key, to ask Cloudflare whether a form's token is good.",
		schema: (value) => value?.trim() || undefined
	},
	LEGAL_NAME: {
		description:
			'Who answers for this Seilide and its data, for /privacidad (GDPR, art. 13): a name. Public.',
		schema: (value) => value?.trim() || undefined
	},
	LEGAL_EMAIL: {
		description: 'Where to write to them about their data, for /privacidad. Public.',
		schema: (value) => value?.trim() || undefined
	},
	LEGAL_HOSTING: {
		description:
			'Whose servers it is on and in which country, for /privacidad, e.g. `Ejemplo GmbH, en Alemania`. Public.',
		schema: (value) => value?.trim() || undefined
	},
	TURN_HOST: {
		description:
			"The calls' coturn (#330, compose.prod.yaml), by its name: `turn.seilide.app`. It passes the sound when the two devices cannot reach each other (a tablet on mobile data). Without it, calls only connect when the two see each other (the same network).",
		schema: (value) => value?.trim() || undefined
	},
	TURN_SECRET: {
		description:
			"coturn's shared secret (`static-auth-secret`, `use-auth-secret`), for the short-lived passwords Seilide hands each call: `openssl rand -hex 32`, the same in coturn's. Without it, only coturn's STUN.",
		schema: (value) => value || undefined
	},
	BETTER_AUTH_SECRET: {
		description:
			"Secret used to sign tokens and to encrypt what the app keeps (the houses' keys). 32 characters generated with high entropy: `openssl rand -base64 32`."
	},
	SCW_ACCESS_KEY: {
		description:
			"The KMS (#326, family-secret.ts): the access key of Scaleway's IAM application for Seilide, with only Key Manager's permission and a condition on the VPS's IP. With the three SCW_* set, each family's secrets are kept with its own data key, wrapped by Key Manager; without them, as before (BETTER_AUTH_SECRET alone).",
		schema: (value) => value || undefined
	},
	SCW_SECRET_KEY: {
		description: 'Its secret key.',
		schema: (value) => value || undefined
	},
	SCW_KMS_KEY_ID: {
		description: "The Key Manager key that wraps the families' data keys (symmetric encryption).",
		schema: (value) => value || undefined
	},
	SCW_DEFAULT_REGION: {
		description: 'Its region: `fr-par` by default.',
		schema: (value) => value || 'fr-par'
	}
});

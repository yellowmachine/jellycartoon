/**
 * A name from the browser, as a path inside the folder it goes to: no `..`, no names hidden by a dot (the scan
 * would not see them), no control characters nor backslashes. Null if nothing is left.
 */
export function cleanRelative(value: string): string | null {
	const parts = value
		.split('/')
		.map((p) =>
			p
				// eslint-disable-next-line no-control-regex
				.replace(/[\u0000-\u001f\u007f\\]/g, '')
				.trim()
				.replace(/^\.+/, '')
				.trim()
				.slice(0, 200)
		)
		.filter(Boolean);
	return parts.length ? parts.join('/') : null;
}

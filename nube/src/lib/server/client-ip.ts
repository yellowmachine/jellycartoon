import type { RequestEvent } from '@sveltejs/kit';

/**
 * Who asks, behind the VPS's proxy (Traefik): the address it saw, the last one it added to
 * X-Forwarded-For (those before it are whatever the visitor sent). `getClientAddress()` alone gives
 * the proxy's, the same for everybody.
 */
export const clientIp = ({
	request,
	getClientAddress
}: Pick<RequestEvent, 'request' | 'getClientAddress'>) =>
	request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || getClientAddress();

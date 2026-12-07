import { expect, test } from 'bun:test';
import {
	carrierOf,
	countryName,
	flagOf,
	originOfTracking,
	trackingFrom,
	trackingLabel
} from './tracking.ts';

test('carriers known by their page; Amazon only by its tracking pages', () => {
	expect(carrierOf('https://www.correos.es/es/es/herramientas/localizador/envios')).toBe('Correos');
	expect(carrierOf('https://s.correosexpress.com/SeguimientoSinCP/search?n=1')).toBe(
		'Correos Express'
	);
	expect(carrierOf('https://www.seur.com/livetracking/?x=1')).toBe('SEUR');
	expect(carrierOf('https://www.ups.com/track?tracknum=1Z')).toBe('UPS');
	expect(carrierOf('https://mydhl.express.dhl/us/en/tracking.html#/results?id=6346166794')).toBe(
		'DHL'
	);
	expect(carrierOf('https://track.amazon.es/tracking/ABC')).toBe('Amazon');
	expect(carrierOf('https://www.amazon.es/progress-tracker/package/ref=x')).toBe('Amazon');
	expect(carrierOf('https://www.amazon.es/dp/B0C')).toBeNull();
	expect(carrierOf('https://tienda.com/pedido/12')).toBeNull();
	expect(trackingLabel('https://www.tienda.com/pedido/12')).toBe('tienda.com');
});

test('pasted: the link in the e-mail’s text, or a number made its carrier’s page', () => {
	expect(trackingFrom('Sigue tu pedido: https://www.seur.com/livetracking/?id=9 ¡Gracias!')).toBe(
		'https://www.seur.com/livetracking/?id=9'
	);
	expect(trackingFrom('1z 999 aa1 01 2345 6784')).toBe(
		'https://www.ups.com/track?loc=es_ES&tracknum=1Z999AA10123456784'
	);
	expect(trackingFrom('LX123456789ES')).toContain('correos.es');
	expect(trackingFrom('PQ4F6P0700034720128001R')).toContain('correos.es');
	expect(trackingFrom('0123456789')).toBe('https://t.17track.net/es#nums=0123456789');
	// Its # kept: DHL's number is there.
	expect(trackingFrom('https://mydhl.express.dhl/us/en/tracking.html#/results?id=6346166794')).toBe(
		'https://mydhl.express.dhl/us/en/tracking.html#/results?id=6346166794'
	);
	expect(trackingFrom('hola')).toBeNull();
	expect(trackingFrom('')).toBeNull();
	expect(trackingFrom('javascript:alert(1)')).toBeNull();
});

test('where it was sent from: a postal number’s last letters, pasted or in its page’s address', () => {
	expect(originOfTracking('LX123456789CN')).toBe('CN');
	expect(originOfTracking(trackingFrom('lx 123 456 789 de'))).toBe('DE');
	expect(originOfTracking('https://t.17track.net/es#nums=RB987654321SG')).toBe('SG');
	// A courier's number says nothing; nor letters that are no country.
	expect(originOfTracking('1Z999AA10123456784')).toBeNull();
	expect(
		originOfTracking('https://mydhl.express.dhl/us/en/tracking.html#/results?id=6346166794')
	).toBeNull();
	expect(originOfTracking('LX123456789QQ')).toBeNull();
	expect(originOfTracking(null)).toBeNull();
	expect(countryName('DE')).toBe('Alemania');
	expect(flagOf('de')).toBe('🇩🇪');
});

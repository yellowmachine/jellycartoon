/**
 * The screenshots' example family (#495): invented, never anyone's. Written as the database's
 * owner (row security does not apply to it), into the family of the account capturas.ts signed
 * up. The days, around today: the pages always show «this month» full.
 *
 *   bun scripts/capturas/datos.ts <owner database URL> <email>
 */
import postgres from 'postgres';

const [url, email] = process.argv.slice(2);
if (!url || !email) throw new Error('Uso: datos.ts <MIGRATE_DATABASE_URL> <email>');
const sql = postgres(url, { max: 1, onnotice: () => {} });

/** A day `n` days from today, as Postgres' date. */
const day = (n: number) => {
	const d = new Date();
	d.setDate(d.getDate() + n);
	return d.toISOString().slice(0, 10);
};
/** This month's day `n`, but not after today (a receipt is never from the future). */
const thisMonth = (n: number) => {
	const d = new Date();
	const today = d.getDate();
	d.setDate(Math.min(n, today));
	return d.toISOString().slice(0, 10);
};
/** The same day, `back` months ago. */
const monthsAgo = (back: number, n: number) => {
	const d = new Date();
	d.setDate(1);
	d.setMonth(d.getMonth() - back);
	d.setDate(n);
	return d.toISOString().slice(0, 10);
};

try {
	const [me] = await sql`
		select u.id, m.family_id from auth."user" u join family_member m on m.user_id = u.id
		where u.email = ${email}`;
	if (!me) throw new Error(`No hay cuenta para ${email}`);
	const family = me.family_id as string;
	const userId = me.id as string;

	// Gastos: tickets with their lines, bills and fixed ones, this month and the two before.
	type Line = [text: string, amount: number, tag: string];
	const expense = async (
		date: string,
		store: string,
		category: string,
		source: string,
		lines: Line[],
		total?: number
	) => {
		const sum = total ?? lines.reduce((s, [, a]) => s + a, 0);
		const [row] = await sql`
			insert into expense (family_id, date, store, category, total, source, user_id)
			values (${family}, ${date}, ${store}, ${category}, ${sum}, ${source}, ${userId})
			returning id`;
		for (const [i, [text, amount, tag]] of lines.entries())
			await sql`
				insert into expense_line (family_id, expense_id, position, text, amount, tag)
				values (${family}, ${row!.id}, ${i}, ${text}, ${amount}, ${tag})`;
		return row!.id as number;
	};
	const shop: Line[] = [
		['Tomate pera', 289, 'Fruta y verdura'],
		['Plátano de Canarias', 245, 'Fruta y verdura'],
		['Pechuga de pollo', 612, 'Carne y pescado'],
		['Leche semidesnatada 6 l', 534, 'Lácteos y huevos'],
		['Huevos L docena', 289, 'Lácteos y huevos'],
		['Pan de pueblo', 180, 'Panadería'],
		['Arroz redondo', 165, 'Despensa'],
		['Aceite de oliva 1 l', 895, 'Despensa'],
		['Galletas', 219, 'Caprichos'],
		['Detergente', 675, 'Limpieza']
	];
	for (const [back, scale] of [
		[0, 1],
		[1, 1.08],
		[2, 0.95]
	] as const) {
		const at = (n: number) => (back === 0 ? thisMonth(n) : monthsAgo(back, n));
		const lines = shop.map(([t, a, tag]): Line => [t, Math.round(a * scale), tag]);
		await expense(at(3), 'Supermercado El Sol', 'Supermercado', 'ticket', lines);
		await expense(at(10), 'Supermercado El Sol', 'Supermercado', 'ticket', lines.slice(0, 7));
		await expense(at(1), 'Frutería Lola', 'Supermercado', 'ticket', [
			['Naranjas 3 kg', 450, 'Fruta y verdura'],
			['Fresas', 299, 'Fruta y verdura'],
			['Patatas 5 kg', 399, 'Fruta y verdura']
		]);
		await expense(at(6), 'Gasolinera Ruta 3', 'Gasolina', 'ticket', [
			['Gasolina 95', Math.round(5840 * scale), 'Otros']
		]);
		await expense(at(8), 'Pizzería La Plaza', 'Restaurantes', 'ticket', [
			['Pizzas y bebidas', Math.round(4260 * scale), 'Otros']
		]);
		await expense(at(2), 'Farmacia Plaza', 'Farmacia y salud', 'ticket', [
			['Jarabe para la tos', 785, 'Medicamentos'],
			['Crema solar', 1290, 'Higiene']
		]);
		const light = await expense(
			at(5),
			'Compañía de la luz',
			'Facturas',
			'factura',
			[],
			Math.round(6780 * scale)
		);
		// Read as a light bill (#232): the month before, by periods, for Energía → Simulación.
		const start = monthsAgo(back + 1, 1);
		const end = new Date(`${monthsAgo(back, 1)}T12:00:00Z`);
		end.setUTCDate(0);
		const kwh = (n: number) => Math.round(n * scale);
		const period = (P1: number, P2: number, P3: number) => [
			{ name: 'P1', value: P1 },
			{ name: 'P2', value: P2 },
			{ name: 'P3', value: P3 }
		];
		const details = {
			tariff: 'Tres periodos · 2.0TD',
			consumption: period(kwh(95), kwh(70), kwh(115)),
			power: period(4.6, 4.6, 0).slice(0, 2),
			powerPrice: [
				{ name: 'P1', value: 0.0857 },
				{ name: 'P2', value: 0.0022 }
			],
			maxPower: [{ name: 'P1', value: 3.9 }],
			unitPrice: null,
			pricing: 'periodos',
			energyPrice: period(0.21, 0.15, 0.11),
			electricityTax: 5.11269632,
			vat: 21,
			areaAverage: null
		};
		await sql`
			insert into bill (family_id, expense_id, kind, period_start, period_end, consumption, unit, details)
			values (${family}, ${light}, 'Luz', ${start}, ${end.toISOString().slice(0, 10)},
				${kwh(280)}, 'kWh', ${sql.json(details)})`;
		await expense(at(13), 'Supermercado El Sol', 'Supermercado', 'ticket', lines.slice(2, 9));
		await expense(at(1), 'Comunidad de vecinos', 'Casa', 'fijo', [], 6500);
		await expense(at(4), 'Seguro del coche', 'Seguros', 'fijo', [], 3850);
		await expense(at(9), 'Material del cole', 'Niños', 'mano', [], Math.round(2340 * scale));
		await expense(at(7), 'Películas en casa', 'Suscripciones', 'fijo', [], 1299);
	}

	// Agenda: who is in the family, and their week.
	const people: Record<string, number> = {};
	for (const [name, avatar] of [
		['Lucía', 'conejo'],
		['Pablo', 'leon'],
		['Abuela Carmen', 'tortuga']
	]) {
		const [row] = await sql`
			insert into family_person (family_id, name, avatar) values (${family}, ${name}, ${avatar})
			returning id`;
		people[name!] = row!.id;
	}
	const event = async (
		title: string,
		startDay: string,
		startTime: string | null,
		who: string[],
		repeat: string | null = null,
		notes: string | null = null
	) => {
		const [row] = await sql`
			insert into calendar_event (family_id, title, notes, start_day, start_time, repeat, user_id)
			values (${family}, ${title}, ${notes}, ${startDay}, ${startTime}, ${repeat}, ${userId})
			returning id`;
		for (const name of who)
			await sql`
				insert into calendar_event_person (family_id, event_id, person_id)
				values (${family}, ${row!.id}, ${people[name]!})`;
	};
	// From this week's Monday, whatever today is: the week is full.
	const monday = (k: number) => day(k - ((new Date().getDay() + 6) % 7));
	await event('Natación', monday(-7), '17:00', ['Lucía'], 'FREQ=WEEKLY;BYDAY=MO,WE');
	await event('Fútbol', monday(-6), '18:00', ['Pablo'], 'FREQ=WEEKLY;BYDAY=TU,TH');
	await event('Reunión del cole', monday(2), '16:45', []);
	await event('Recoger el coche del taller', monday(2), '10:00', []);
	await event('Dentista', monday(4), '17:30', ['Lucía'], null, 'Llevar la tarjeta sanitaria');
	await event('Excursión a la sierra', monday(5), '09:00', ['Lucía', 'Pablo']);
	await event('Cumpleaños de la abuela', monday(6), null, ['Abuela Carmen'], 'FREQ=YEARLY');

	// Carretera: places kept with a name (Madrid and around, invented addresses).
	for (const [name, lon, lat, address] of [
		['Casa', -3.7038, 40.4168, 'Calle de Ejemplo 1, Madrid'],
		['Cole', -3.6925, 40.4232, 'Avenida del Colegio 12, Madrid'],
		['Casa de la abuela', -4.0273, 39.8628, 'Plaza Mayor 3, Toledo'],
		['Playa', -0.4815, 38.3452, 'Paseo del Mar, Alicante']
	] as const)
		await sql`
			insert into saved_place (family_id, user_id, name, lon, lat, address)
			values (${family}, ${userId}, ${name}, ${lon}, ${lat}, ${address})`;

	// Carretera: a route kept with its stops, long names as people write them.
	await sql`
		insert into saved_route (family_id, user_id, name, stops, line, distance, duration)
		values (${family}, ${userId}, 'A casa de la abuela por la autovía', ${sql.json([
			{ name: 'Casa', at: [-3.7038, 40.4168] },
			{ name: 'Gasolinera Repsol Autovía de Toledo km 34', at: [-3.83, 40.15] },
			{ name: 'Casa de la abuela', at: [-4.0273, 39.8628] }
		])}, ${sql.json([
			[-3.7038, 40.4168],
			[-3.83, 40.15],
			[-4.0273, 39.8628]
		])}, 74100, 4080)`;

	// Nevera: post-its for everyone, and the shopping list with a couple already bought.
	for (const [text, until] of [
		['Llamar al fontanero', null],
		['La cena está en el horno 🍲', day(0)],
		['Mañana, comida con la abuela', day(1)]
	] as const)
		await sql`
			insert into fridge_note (family_id, user_id, text, until)
			values (${family}, ${userId}, ${text}, ${until})`;
	const [list] = await sql`
		insert into fridge_note (family_id, kind, user_id, text)
		values (${family}, 'list', ${userId}, 'Lista de la compra') returning id`;
	for (const [text, done] of [
		['leche', false],
		['pan', false],
		['huevos', false],
		['tomates', false],
		['detergente', false],
		['yogures', true],
		['plátanos', true]
	] as const)
		await sql`
			insert into fridge_item (family_id, note_id, text, done, user_id)
			values (${family}, ${list!.id}, ${text}, ${done}, ${userId})`;

	// Medicación (#308): the grandmother's pills, one in the morning and one at night (the Vista, #525).
	await sql`
		insert into medication (family_id, person_id, name, dose, times, start_day, user_id, consent_by, consent_at)
		values (${family}, ${people['Abuela Carmen']!}, 'Sintrom', '1 pastilla', '{09:00,21:00}', ${day(-30)}, ${userId}, ${userId}, now())`;

	// Enchufes (#396): two that have connected before (not now: no Shelly here).
	for (const [id, name, kind, output] of [
		['capturas-lampara', 'Lámpara del salón', 'lampara', true],
		['capturas-termo', 'Termo', 'termo', false]
	] as const)
		await sql`
			insert into plug (id, family_id, name, kind, hash, device_id, output, last_seen_at)
			values (${id}, ${family}, ${name}, ${kind}, ${id}, ${id}, ${output}, now())`;

	// What they used, hour by hour, the last 120 days (Consumo, Previsión, Simulación): the water
	// heater 2 kW from 19 to 21 every day; a washing machine, 3 cycles a week at 19, of 2 hours.
	await sql`
		insert into plug (id, family_id, name, kind, hash, device_id, output, last_seen_at)
		values ('capturas-lavadora', ${family}, 'Lavadora', 'lavadora', 'capturas-lavadora',
			'capturas-lavadora', false, now())`;
	await sql`
		insert into plug_energy (plug_id, family_id, hour, wh)
		select 'capturas-termo', ${family}, (d::date + h) at time zone 'Europe/Madrid', 2000
		from generate_series(current_date - 120, current_date - 1, interval '1 day') d,
			unnest(array[time '19:00', time '20:00']) h`;
	await sql`
		insert into plug_energy (plug_id, family_id, hour, wh)
		select 'capturas-lavadora', ${family}, (d::date + h) at time zone 'Europe/Madrid', 600
		from generate_series(current_date - 120, current_date - 1, interval '1 day') d,
			unnest(array[time '19:00', time '20:00']) h
		where extract(isodow from d) in (1, 3, 6)`;

	// Energía → Simulación: one kept, the appliances to valle.
	await sql`
		insert into energy_simulation (family_id, name, query)
		values (${family}, 'Termo y lavadora de noche', 'aparato=capturas-termo&aparato=capturas-lavadora')`;

	// Temperatura (#508): two rooms' Shelly H&T, a reading every 10 minutes for two days.
	for (const [id, name, base, battery] of [
		['shellyhtg3-capturas1', 'Dormitorio', 18.5, null],
		['shellyhtg3-capturas2', 'Salón', 21, 76]
	] as const) {
		await sql`
			insert into plug (id, family_id, name, kind, hash, device_id, last_seen_at, created_at)
			values (${id}, ${family}, ${name}, 'otro', ${id}, ${id}, now(), now() - interval '2 days')`;
		await sql`
			insert into plug_reading (plug_id, family_id, at, temp_c, humidity, battery, external)
			select ${id}, ${family}, t,
				round((${base} + 1.5 * sin(extract(epoch from t) / 13751) + random() * 0.2)::numeric, 1),
				round((52 + 6 * cos(extract(epoch from t) / 13751))::numeric, 1),
				${battery}, ${battery === null}
			from generate_series(now() - interval '2 days', now() - interval '3 minutes', interval '10 minutes') t`;
	}

	// The Salón is the house's sensor (#557), for the errands below.
	await sql`update plug set home = true where id = 'shellyhtg3-capturas2'`;

	// The butane stove in the Salón (#677): two half-hour runs its sensor sees (a rise of 0,5 °C every
	// 5 minutes, heat-runs.ts), yesterday and the day before at 19:00, and the bottle put on 8 days ago.
	for (const back of [1, 2]) {
		const from = sql`(current_date - ${back}::int + time '18:00') at time zone 'Europe/Madrid'`;
		await sql`
			delete from plug_reading where plug_id = 'shellyhtg3-capturas2'
				and at > ${from} - interval '15 minutes' and at < ${from} + interval '50 minutes'`;
		await sql`
			insert into plug_reading (plug_id, family_id, at, temp_c, humidity, battery, external)
			select 'shellyhtg3-capturas2', ${family}, ${from} + n * interval '5 minutes',
				case when n <= 6 then 18 + n * 0.5 else 20.5 end, 55, 76, false
			from generate_series(0, 8) n where n <> 7`;
	}
	const [butane] = await sql`
		insert into fuel (family_id, kind, starts_on_buy) values (${family}, 'butano', true)
		returning id`;
	const [stove] = await sql`
		insert into fuel_spot (family_id, fuel_id, name, heats, guess_days, sensor_id)
		values (${family}, ${butane!.id}, '', true, 20, 'shellyhtg3-capturas2') returning id`;
	await sql`
		insert into fuel_unit (family_id, fuel_id, spot_id, started_on, from_stock)
		values (${family}, ${butane!.id}, ${stove!.id}, ${day(-8)}, false)`;
	await sql`
		insert into fuel_event (family_id, fuel_id, kind, day, quantity)
		values (${family}, ${butane!.id}, 'ajuste', ${day(-8)}, 2)`;

	// Encargos (#557): two to come, one done yesterday and one that was not needed.
	const notice = (text: string) => ({ to: 'yo', userIds: [], names: [], text, level: 'normal' });
	const cold = [
		{
			kind: 'temperatura',
			words: [],
			negate: false,
			temperature: { sensorId: null, name: null, below: true, degrees: 15 }
		}
	];
	const termo = { plugId: 'capturas-termo', name: 'Termo', on: true, minutes: 60 };
	const at = (d: string, time: string) => ({
		kind: 'en_fecha',
		words: [],
		minutesBefore: 0,
		time,
		day: d
	});
	for (const [said, understood, spec, paused, firedAt, why] of [
		[
			'Mañana a las 9, si en casa hay menos de 15 grados, pon el termo una hora',
			'Si en casa hay menos de 15 °C, encenderé «Termo» 1 hora.',
			{
				when: at(day(1), '09:00'),
				conditions: cold,
				then: 'enchufe',
				plug: termo,
				notice: notice(''),
				once: true,
				say: false
			},
			false,
			null,
			null
		],
		[
			'Dentro de tres días a las 8, si va a llover, avísame para recoger la ropa',
			'Si va a llover en las próximas 12 h, te avisaré: «Recoge la ropa del tendedero».',
			{
				when: at(day(3), '08:00'),
				conditions: [
					{
						kind: 'tiempo',
						words: [],
						negate: false,
						weather: { what: 'lluvia', hours: 12, threshold: 60, where: 'casa' }
					}
				],
				then: 'avisar',
				notice: notice('Recoge la ropa del tendedero'),
				once: true,
				say: false
			},
			false,
			null,
			null
		],
		[
			'Ayer a las 9 pon el termo si hace frío',
			'Si en casa hay menos de 15 °C, encenderé «Termo» 1 hora.',
			{
				when: at(day(-1), '09:00'),
				conditions: cold,
				then: 'enchufe',
				plug: termo,
				notice: notice(''),
				once: true,
				say: false
			},
			true,
			`${day(-1)} 09:00`,
			'en casa hay 13,8 °C, menos de 15 °C: encendido «Termo» 1 hora'
		],
		[
			'Antes de ayer a las 7:30 pon el termo si hace frío',
			'Si en casa hay menos de 15 °C, encenderé «Termo» 1 hora.',
			{
				when: at(day(-2), '07:30'),
				conditions: cold,
				then: 'enchufe',
				plug: termo,
				notice: notice(''),
				once: true,
				say: false
			},
			true,
			null,
			'en casa hay 17,2 °C, no menos de 15 °C'
		]
	] as const)
		await sql`
			insert into rule (family_id, user_id, said, understood, spec, paused, last_fired_at, last_why)
			values (${family}, ${userId}, ${said}, ${understood}, ${sql.json(spec)}, ${paused}, ${firedAt}, ${why})`;

	// Reglas, «Ahora mismo» (#666): the washing machine ended, so there are clothes hung out, and
	// the rule that waits on it for the evening.
	const [washer] = await sql`
		insert into rule (family_id, user_id, said, understood, spec)
		values (${family}, ${userId}, 'Cuando termine la lavadora, hay ropa tendida',
			'Cuando termine la lavadora, deduciré «Hay ropa tendida».', ${sql.json({
				when: {
					kind: 'enchufe',
					words: ['lavadora'],
					minutesBefore: 0,
					time: null,
					plug: 'termina'
				},
				conditions: [],
				then: 'deducir',
				deduce: { text: 'Hay ropa tendida', days: 0 },
				notice: notice(''),
				once: false,
				say: false
			})}) returning id`;
	await sql`
		insert into rule (family_id, user_id, said, understood, spec)
		values (${family}, ${userId}, 'Cada día a las 23:30, si hay ropa tendida, avísame para recogerla',
			'Cada día a las 23:30, si recuerdo «ropa tendida», te avisaré: «Recoge la ropa».', ${sql.json({
				when: { kind: 'cada_dia', words: [], minutesBefore: 0, time: '23:30' },
				conditions: [{ kind: 'recuerdo', words: ['ropa', 'tendida'], negate: false }],
				then: 'avisar',
				notice: notice('Recoge la ropa'),
				once: false,
				say: false
			})})`;
	await sql`
		insert into memory (family_id, user_id, text, words, until_day, rule_id, because, source)
		values (${family}, ${userId}, 'Hay ropa tendida', ${sql.json(['ropa', 'tendida'])}, ${day(0)}, ${washer!.id},
			'porque «Lavadora» terminó a las 12:40', 'regla')`;

	// Recetas: two saved from a (made-up) cooking site, with their steps ready for the kitchen.
	const step = (text: string, timer: [string, number, string | null] | null = null) => ({
		text,
		timer: timer && { label: timer[0], minutes: timer[1], trigger: timer[2] }
	});
	for (const [title, servings, ingredients, steps, slug] of [
		[
			'Macarrones con tomate',
			4,
			[
				'400 g de macarrones',
				'500 g de tomate triturado',
				'1 cebolla',
				'200 g de carne picada',
				'Queso rallado',
				'Aceite de oliva y sal'
			],
			[
				step('Pon a hervir una olla grande de agua con sal.'),
				step('Pica la cebolla y sofríela con un chorro de aceite.', ['la cebolla', 5, null]),
				step('Añade la carne picada y deja que se dore.', ['la carne', 6, null]),
				step('Echa el tomate y deja que se haga a fuego lento mientras cueces la pasta.', [
					'la salsa',
					15,
					null
				]),
				step('Echa los macarrones al agua hirviendo y remueve.', [
					'la pasta',
					10,
					'eches la pasta'
				]),
				step('Escurre la pasta, mézclala con la salsa y sirve con queso rallado.')
			],
			'macarrones-con-tomate'
		],
		[
			'Tortilla de patatas',
			4,
			['4 patatas', '6 huevos', '1 cebolla', 'Aceite de oliva', 'Sal'],
			[
				step('Pela las patatas y córtalas en láminas finas; pica la cebolla.'),
				step('Fríe la patata y la cebolla a fuego medio en abundante aceite.', [
					'las patatas',
					20,
					null
				]),
				step('Bate los huevos con sal y mézclalos con la patata escurrida.'),
				step('Cuaja la tortilla por un lado, dale la vuelta con un plato y cuájala por el otro.')
			],
			'tortilla-de-patatas'
		]
	] as const)
		await sql`
			insert into recipe (family_id, title, servings, ingredients, steps, source_url, source_name, created_by)
			values (${family}, ${title}, ${servings}, ${sql.json([...ingredients])}, ${sql.json(steps as never)},
				${`https://recetas.ejemplo.es/${slug}`}, 'Recetas de ejemplo', ${userId})`;

	// Another adult with an account, Javier, to call (Llamadas); no password: never signs in.
	const javier = 'capturas-javier';
	await sql`
		insert into auth."user" (id, name, email, email_verified, created_at, updated_at)
		values (${javier}, 'Javier', 'javier@ejemplo.es', true, now(), now())`;
	await sql`
		insert into family_member (user_id, family_id, role) values (${javier}, ${family}, 'member')`;
	await sql`
		insert into family_person (family_id, name, avatar, user_id)
		values (${family}, 'Javier', 'panda', ${javier})`;

	// Paseos: two of Ana's, this week, a loop in the Retiro and one along the river.
	const loop = (lon: number, lat: number, r: number, n: number, start: number) =>
		Array.from({ length: n + 1 }, (_, i): [number, number, number] => {
			const a = (i / n) * 2 * Math.PI;
			return [lon + r * 1.3 * Math.cos(a), lat + r * Math.sin(a), start + i * 20];
		});
	for (const [daysAgo, minutes, metres, lon, lat] of [
		[1, 42, 3650, -3.6835, 40.4153],
		[3, 31, 2700, -3.7203, 40.4005]
	] as const) {
		const start = new Date();
		start.setDate(start.getDate() - daysAgo);
		start.setHours(19, 10, 0, 0);
		const end = new Date(start.getTime() + minutes * 60_000);
		const line = loop(lon, lat, 0.004, (minutes * 60) / 20, Math.floor(start.getTime() / 1000));
		await sql`
			insert into walk (family_id, user_id, started_at, ended_at, distance, points, line, diagnosis)
			values (${family}, ${userId}, ${start}, ${end}, ${metres}, ${line.length}, ${sql.json(line)},
				${sql.json({ fixes: line.length, hiddenFixes: 0, musicFixes: 0, hiddenSeconds: 0, gaps: [] })})`;
	}

	// Coches: the family's, Ana's, parked an hour ago near home with a note.
	const [car] = await sql`
		insert into car (family_id, name, lon, lat, accuracy, parked_at, parked_by, note,
			plate, insurer, assistance_phone, policy_number, insured_until)
		values (${family}, 'El Seat', -3.7012, 40.4189, 8, now() - interval '1 hour', ${userId},
			'Planta -2, plaza 47', '1234 BCD', 'Seguros Sol', '900 000 000', 'P-000123', '2027-09-30')
		returning id`;
	await sql`insert into car_driver (family_id, user_id, car_id) values (${family}, ${userId}, ${car!.id})`;

	// Emergencias: the family's numbers, invented (000 000 is nobody's).
	for (const [name, phone, note] of [
		['Centro de salud', '910 000 000', 'De 8 a 21 h'],
		['Seguro del hogar', '900 000 001', null],
		['Abuela Carmen', '600 000 000', null]
	])
		await sql`insert into emergency_contact (family_id, name, phone, note)
			values (${family}, ${name}, ${phone}, ${note})`;

	// Notas: Ana's, two said (one to the voice, one recorded on the page) and one written for the
	// whole house, with their tags.
	for (const [text, source, shared, tags, hoursAgo] of [
		['Preguntar en el cole por la excursión de Lucía del día 15', 'voz', false, ['cole'], 3],
		[
			'La pintura del salón es Blanco Roto de Bruguer, la de la puerta el gris perla',
			'pagina',
			false,
			['casa'],
			26
		],
		[
			'Revisión de la caldera: llamar al técnico en marzo, el teléfono está en la factura',
			'escrita',
			true,
			['casa'],
			50
		]
	] as const) {
		await sql`
			insert into note (family_id, user_id, text, source, shared, tags, at)
			values (${family}, ${userId}, ${text}, ${source}, ${shared}, ${tags as unknown as string[]},
				now() - make_interval(hours => ${hoursAgo}))`;
	}

	// Deseos: one for each, from shops of any kind; Pablo's, given by Ana (he does not see it).
	const [javierPerson] = await sql`select id from family_person where user_id = ${javier}`;
	for (const [person, title, shop, url, cents, shipping, priority, note, gift] of [
		[
			people['Lucía']!,
			'Bicicleta infantil 20 pulgadas',
			'Decathlon',
			'https://www.decathlon.es/',
			18999,
			0,
			'pronto',
			'Azul o verde',
			false
		],
		[
			people['Pablo']!,
			'LEGO City Comisaría de policía',
			'Amazon',
			'https://www.amazon.es/',
			4999,
			0,
			'primero',
			null,
			true
		],
		[
			people['Abuela Carmen']!,
			'Auriculares inalámbricos',
			'MediaMarkt',
			'https://www.mediamarkt.es/',
			7990,
			399,
			'mas_adelante',
			'Negros',
			false
		],
		[
			javierPerson!.id,
			'Cafetera italiana de 6 tazas',
			'IKEA',
			'https://www.ikea.com/es/',
			1999,
			null,
			'pronto',
			null,
			false
		]
	] as const) {
		await sql`
			insert into wish (family_id, person_id, url, shop, title, price_cents, currency, price_at,
				shipping_cents, priority, note, added_by, gift_by)
			values (${family}, ${person}, ${url}, ${shop}, ${title}, ${cents}, 'EUR', now(), ${shipping},
				${priority}, ${note}, ${userId}, ${gift ? userId : null})`;
	}

	// Viajes → Próximos: a long weekend at the grandmother's in Toledo, there and back, with who goes.
	const [trip] = await sql`
		insert into planned_trip (family_id, user_id, name)
		values (${family}, ${userId}, 'Puente en Toledo con la abuela') returning id`;
	for (const name of ['Lucía', 'Pablo'])
		await sql`
			insert into planned_trip_person (family_id, trip_id, person_id)
			values (${family}, ${trip!.id}, ${people[name]!})`;
	const madrid: [number, number] = [-3.7038, 40.4168];
	const toledo: [number, number] = [-4.0273, 39.8628];
	for (const [from, to, fromName, toName, days, time] of [
		[madrid, toledo, 'Casa', 'Casa de la abuela', 9, '10:00'],
		[toledo, madrid, 'Casa de la abuela', 'Casa', 11, '18:30']
	] as const) {
		const stops = [
			{ name: fromName, at: from },
			{ name: toName, at: to }
		];
		await sql`
			insert into planned_leg (family_id, trip_id, day, time, stops, line, distance, duration)
			values (${family}, ${trip!.id}, ${day(days)}, ${time}, ${sql.json(stops)},
				${sql.json([from, to])}, 72400, 3960)`;
	}

	// Dónde vivís: Madrid's centre, for the weather of the home page and /tiempo (Open-Meteo's own).
	await sql`
		insert into family_settings (family_id, place)
		values (${family}, ${sql.json({ name: 'Madrid', region: 'Madrid', country: 'España', lat: 40.4165, lon: -3.7026 })})
		on conflict (family_id) do update set place = excluded.place`;

	console.log(`[datos] familia de ejemplo lista (${family})`);
} finally {
	await sql.end();
}

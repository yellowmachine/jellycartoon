/**
 * Rules as a family would say them, to be understood both ways (JSON and Pizca, #711) by
 * pizca.ts. Invented, never a family's own: the example family is Ana (who speaks), Luis and
 * María, with plugs Termo, Lámpara salón and Lavadora, sensors Salón (the house's) and Dormitorio,
 * and places Casa and Trabajo.
 */
export const RULE_CASES: { name: string; said: string; possible?: false }[] = [
	{ name: 'cita con aviso', said: 'cuando vengan mis padres, si estoy de viaje avísame' },
	{ name: 'víspera', said: 'la víspera de cualquier cita con el dentista recuérdamelo' },
	{ name: 'nevera', said: 'si alguien apunta leche en la lista de la compra, dímelo' },
	{
		name: 'cada día con lluvia',
		said: 'todos los días a las 8, si va a llover, avisa en casa en voz alta'
	},
	{ name: 'en fecha y enchufe', said: 'mañana a las 7 enciende el termo una hora' },
	{ name: 'pausa', said: 'el lunes a las 8 pon el termo en pausa' },
	{
		name: 'lavadora termina',
		said: 'cuando acabe la lavadora, si va a llover en las próximas 6 horas, avísame que no tienda fuera'
	},
	{
		name: 'deducir',
		said: 'cuando diga que pongo la lavadora, apunta que ese día hay ropa tendida'
	},
	{
		name: 'compra y temporizador',
		said: 'si compro bebida, una hora después ponme un temporizador para sacarla del congelador'
	},
	{ name: 'medicación', said: 'si Luis no marca su toma, avísame a mí y a María' },
	{ name: 'anochecer', said: 'antes de que anochezca, si hay ropa tendida, recuérdame recogerla' },
	{
		name: 'temperatura',
		said: 'cada día a las 6, si en casa hay menos de 15 grados, enciende el termo media hora'
	},
	{
		name: 'dormitorio',
		said: 'a las 23:00 todos los días, si en el dormitorio hace calor, avísame'
	},
	{ name: 'placas', said: 'cada día a las 11, si sobra sol, dime que ponga la lavadora' },
	{
		name: 'llegar con música',
		said: 'cuando llegue a casa sigue con mi música en toda la casa salvo que haya algo sonando'
	},
	{ name: 'franja', said: 'cuando salga del trabajo entre semana, avisa en casa de que voy' },
	{
		name: 'si no y después',
		said: 'cuando llegue a casa, si no suena nada sigue con mi música; si suena algo, avísame; y en los dos casos, si ya es de noche, enciende la lámpara del salón media hora'
	},
	{
		name: 'elsif',
		said: 'cada día a las 7, si hiela avísame de que hiela, si no, si va a llover dime que coja el paraguas, y si no nada'
	},
	{
		name: 'varias cosas',
		said: 'cuando termine la lavadora avísame y además pon un temporizador de 40 minutos para la secadora'
	},
	{
		name: 'pregunta sí/no',
		said: 'cuando empiece algo en la Agenda, si parece de médicos, avísame en voz alta'
	},
	{
		name: 'pregunta opción',
		said: 'cuando compre algo, si es comida para el perro, el gato o ninguno, apunta que hay comida de ese animal'
	},
	{
		name: 'gasto',
		said: 'cuando marque como hecha una cita de peluquería, mete 15 euros en gastos'
	},
	{
		name: 'con permiso',
		said: 'cuando acabe la lavadora avísame, y pregúntame antes de encender el termo una hora'
	},
	{
		name: 'propónmelo',
		said: 'cada día a las 6, si en casa hay menos de 15 grados, propónme encender el termo media hora'
	},
	{
		name: 'decide la IA',
		said: 'el día antes de cada cita de la Agenda, recuérdame lo que tenga que llevar según la cita'
	},
	{
		name: 'decide con enchufes',
		said: 'cuando vaya a helar esta noche, piensa qué conviene hacer en casa y avísame; los enchufes, pregúntame antes'
	},
	{
		name: 'si falla el enchufe',
		said: 'cuando llegue a casa enciende la lámpara del salón media hora; si no responde, vuelve a probar un par de veces y si no, avísame'
	},
	{
		name: 'si no se sabe',
		said: 'cada día a las 6, si en casa hay menos de 15 grados enciende el termo media hora; si no se puede saber la temperatura, avísame'
	},
	{
		name: 'otra persona en un sitio',
		said: 'si María está en casa, enciende la lámpara',
		possible: false
	},
	{
		name: 'aparato que no hay',
		said: 'cuando llegue a casa enciende el aire acondicionado',
		possible: false
	}
];

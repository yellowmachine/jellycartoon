---
title: 'Satélite de voz'
description: 'Una Raspberry con micrófono y altavoz en una habitación, que habla con Seilide.'
---

Una Raspberry (o un PC) con micrófono y altavoz en una habitación: oye la palabra («Alexa» u
«hola casita»), manda la orden a Seilide y contesta con la voz de la familia. Funciona sin
jellycartoon (temporizadores, alarmas, agenda, nevera, lo que recuerda, preguntas); con
jellycartoon, además, la música, la radio y los altavoces de la casa (#296).

## Lo que hace falta

- Una Raspberry Pi 4 o 5 con **Raspberry Pi OS de 64 bits** (o Debian), o un PC con Linux
  (un mini PC, un portátil viejo): la imagen es para las dos (arm64 y amd64), y Docker baja la
  que toca.
- Un micrófono USB y un altavoz (el de la salida de auriculares vale); en un portátil, los suyos.
- Docker, instalado como dice su documentación para ese sistema:
  https://docs.docker.com/engine/install/ (en la Raspberry, la de Debian).

## Instalarlo

1. En Seilide, **Ajustes → Familia → «Satélites de voz» → Añadir**, con el nombre de la
   habitación. Enseña su `SERVER_URL` y su clave una sola vez: cópialas.
2. En la Raspberry, una carpeta con `compose.prod.yaml`, `actualizar.sh`, `cosign.pub` y
   `.env.example` de aquí. El último, copiado como `.env`, con esas dos líneas rellenas.
3. El micrófono y el altavoz, por su nombre en ALSA: `arecord -L` y `aplay -L` (por ejemplo
   `plughw:CARD=Microphone` y `plughw:CARD=Headphones`), en `MIC` y `SPEAKER`.
4. `./actualizar.sh --instalar`: comprueba la firma de la última versión, la pone y deja la
   actualización de cada noche en el crontab. Para ver que oye:
   `docker compose -f compose.prod.yaml logs -f satellite` («Escuchando «Alexa» en …»).

En un PC los nombres de ALSA son otros (el audio integrado suele ser `plughw:CARD=PCH`). Si
tiene escritorio, su PulseAudio o PipeWire puede tener la tarjeta cogida y el satélite no oír ni
sonar: mejor sin sesión gráfica, o con el audio del escritorio apagado. Sin probar aún.

## Las actualizaciones, firmadas

Se actualiza solo cada noche a las 4:30 con `actualizar.sh`, desde el crontab (#643, fase 4), y
solo con imágenes firmadas con la clave de la familia. Así, alguien que entrara en la cuenta de
GitHub podría publicar una imagen, pero no firmarla, y el satélite no la instalaría.

- La imagen se firma con [cosign](https://github.com/sigstore/cosign) y una clave que solo está en
  el PC de quien publica, nunca en GitHub (`scripts/firmar-satelite.sh vX.Y.Z`, después de que acabe
  la Action de la versión). Sin el registro de transparencia: lo que protege es la clave, y el
  satélite la comprueba sin depender de ningún servicio de Sigstore.
- El satélite comprueba la firma con su `cosign.pub`, copiado al instalarlo y nunca bajado otra vez
  (una clave bajada de GitHub podría ser la del atacante). Fija la imagen por su digest en
  `SATELLITE_IMAGE`, en el `.env`, y nunca pone una versión más antigua que la que tiene.
- cosign corre con su propia imagen, fijada por digest en `actualizar.sh`.
- Lo que hace queda en `actualizar.log`, junto al script. Para actualizar ya: `./actualizar.sh`.

Una versión que salió sin firmar no se instala nunca: se queda en la anterior hasta la siguiente
firmada.

### La clave de firmar

La privada, `cosign.key`, nunca va al repositorio; la pública, `satellite/cosign.pub`, sí.

- **Crearla, una sola vez**, en una terminal normal (pide la contraseña dos veces):

  ```sh
  mkdir -p ~/.config/seilide && cd ~/.config/seilide && docker run --rm -it --user "$(id -u)" \
    -v "$PWD:/w" -w /w ghcr.io/sigstore/cosign/cosign:v3.1.6 generate-key-pair
  ```

  Deja `cosign.key` y `cosign.pub` en `~/.config/seilide`. El `cosign.pub` se copia a
  `satellite/cosign.pub` y a cada satélite.

- **Guardarla:** la contraseña en el gestor de contraseñas, y una copia de `cosign.key` en otro
  sitio distinto. El fichero va cifrado con la contraseña: juntos, quien entre en ese sitio tiene
  las dos cosas. La contraseña sola no sirve sin el fichero.
- **Firmar desde otra máquina** (un clon nuevo del repositorio) necesita:
  - `cosign.key` en `~/.config/seilide/`, o en otra ruta con `COSIGN_KEY=/ruta/cosign.key`;
  - su contraseña;
  - `gh` con sesión y permiso de paquetes: `gh auth login` y luego
    `gh auth refresh -h github.com -s write:packages`;
  - Docker y `jq`.

  El script comprueba que la clave es la de `satellite/cosign.pub` antes de firmar. Cada máquina con
  la clave es un sitio más de donde robarla: mejor solo una, y la copia.

- **Si se pierde** (o se teme que la tiene otro): se crea otra y su `cosign.pub` va al repositorio y
  a cada satélite, a mano por ssh, junto a su `actualizar.sh`. Mientras tanto, los satélites siguen
  con su versión; solo dejan de actualizarse.

## Los ajustes del `.env`

| Variable                   | Por defecto         | Para qué                                                                                                                                                                                                                                          |
| -------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SERVER_URL`               | (obligatoria)       | La dirección de Seilide, la que enseña al darlo de alta.                                                                                                                                                                                          |
| `SATELLITE_KEY`            | (obligatoria)       | Su clave, también de ahí. Sin ellas dos el compose no se levanta.                                                                                                                                                                                 |
| `MIC`                      | `default`           | El micrófono, por su nombre en ALSA (`arecord -L`).                                                                                                                                                                                               |
| `MIC_RATE`, `MIC_CHANNELS` | `48000`, `2`        | Lo que da el micrófono tal cual (`/proc/asound/cardN/stream0`), para que ALSA no tenga que convertir. Un micrófono de un canal: `MIC_CHANNELS=1`.                                                                                                 |
| `MIC_CHANNEL`              | (vacía)             | Solo ese canal del micrófono (desde 0), en vez de mezclarlos: el reSpeaker XVF3800 da el sonido sin eco en el `0` y el micrófono en bruto en el `1`.                                                                                              |
| `SPEAKER`                  | (el de por defecto) | El altavoz, por su nombre en ALSA (`aplay -L`).                                                                                                                                                                                                   |
| `SNAPCLIENT_SOUNDCARD`     | (el de `SPEAKER`)   | Otro altavoz para la música de la casa.                                                                                                                                                                                                           |
| `LINE_IN`                  | (vacía)             | Otra entrada que suena por los altavoces, mezclada con la voz y la música: el sonido de un PC por una tarjeta USB (`plughw:CARD=CODEC`). Enciende [la mezcla](#la-mezcla-voz-música-y-entrada).                                                   |
| `ECHO_REFERENCE`           | (vacía)             | La tarjeta del micrófono que cancela el eco (el reSpeaker XVF3800: `plughw:CARD=Array`): le llega en mono lo que suena, aunque los altavoces cuelguen de otra. Enciende [la mezcla](#la-mezcla-voz-música-y-entrada).                             |
| `WAKE_WORD`                | `hola_casita`       | Su palabra, hasta que la familia elija una en Seilide: `hola_casita`, `alexa`, `okapi`, `ocarina`, `kusanagi`, `makoto`, `oye_alizee`, `bonjour_alizee`, `eccomi_qua`, `oye_jimena` o `juliana`.                                                  |
| `WAKE_THRESHOLD`           | `0.3`               | Cuánto tiene que parecerse lo que oye a la palabra (0 a 1). Más bajo, la oye mejor, pero también se despierta más sin que se la digan.                                                                                                            |
| `WAKE_MARGIN_DB`           | `15`                | Cuánto más fuerte que el ruido de fondo tiene que ser la voz para contar como que se habla, como el «Margen» del móvil.                                                                                                                           |
| `WAKE_SILENCE_MS`          | `800`               | Cuánto silencio, en milisegundos, da la orden por acabada. Más corto contesta antes, pero corta a quien hace una pausa.                                                                                                                           |
| `WAKE_EARLY_MS`            | `300`               | Con este silencio manda ya lo dicho a oír, sin esperar al final, y contesta antes; `0`, no.                                                                                                                                                       |
| `BARGE_IN`                 | `0`                 | `1`: también oye la palabra mientras piensa o contesta, y le corta para oír la nueva orden (#373). Solo con un micrófono que cancele el eco (un reSpeaker XVF3800, con el altavoz en su salida o con `ECHO_REFERENCE`): si no, se oye a sí mismo. |
| `PLUG_PORT`                | `8790`              | El puerto donde se conectan los enchufes Shelly ([por el satélite](#los-enchufes-por-el-satélite)). En la red de casa; no se publica fuera.                                                                                                       |
| `ALTA_CLAVE`               | (vacía)             | Opcional: con ella, su página `/alta` se abre para administrar los aparatos, como «administra los aparatos». Solo en el satélite, nunca en Seilide.                                                                                               |
| `TZ`                       | `Europe/Madrid`     | Su hora.                                                                                                                                                                                                                                          |
| `COMPOSE_PROFILES`         | (vacío)             | `dns` en uno solo de los satélites: el [DNS de la casa](#el-dns-de-la-casa-adguard-home).                                                                                                                                                         |

«Por defecto» es lo que pone el compose si la variable falta; el `.env.example` que se copia al
instalar ya trae `WAKE_WORD="alexa"` y `WAKE_THRESHOLD="0.5"`. Cambiar el `.env` necesita
`docker compose -f compose.prod.yaml up -d` para que valga.

## La palabra que lo despierta

Cada satélite empieza con la de su `WAKE_WORD`. Si la familia elige una en Seilide (Ajustes →
Familia → «Palabra que los despierta»), esa vale para todos, y para los móviles y tablets en
Carretera y Cocina. Los satélites cambian en unos segundos, sin reiniciar, y la recuerdan aunque
arranquen sin conexión. Si dos aparatos oyen la misma orden, Seilide solo hace la primera en llegar
(`order-twins.ts`), salvo en Carretera y en lo que llega por la app de casa. `WAKE_THRESHOLD` sigue siendo de cada
satélite, porque depende de su micrófono y de su habitación.

## En qué idioma se le habla

Cada satélite tiene sus idiomas en **Ajustes → Familia → «Satélites de voz» → Le hablan en**:
español, inglés, francés o italiano (#647). Con uno solo, el reconocimiento (el Whisper de la casa, también
directo, o OpenRouter) oye en ese idioma, y contesta en él. Con varios, el reconocimiento adivina
cuál es, y **Contesta en** elige: uno de ellos o «Como le hablen». Una orden corta puede salir en el
idioma que no es, así que con uno solo oye mejor. Lo cambia al momento, sin tocar la Raspberry. La
palabra que lo despierta es la misma en cualquier idioma.

Cada idioma tiene su voz y sus frases de espera, para toda la familia, en **«Su voz»**: aparece un
bloque por cada idioma en que contesta algún satélite (el español siempre, que es también el de la
Vista), y cada desplegable ofrece solo las voces que lo hablan bien. Las de Microsoft (MAI) son de un
solo idioma (Marta y Valeria en español; Olivia, Emily y Ethan en inglés; Soleil, Harper y Marc en
francés; Rosa, Harper y Luca en italiano). Las de ElevenLabs, Grok y Gemini hablan los cuatro. Sin
elegir, el español usa Kore y los otros una rápida de Microsoft: Olivia, Soleil y Rosa. «Cómo
habla» es solo del español, porque describe un acento.

Con «Como le hablen», la IA dice en qué idioma contesta (`answer_language`, junto a su respuesta),
y la respuesta se dice con la voz de ese idioma. Las frases de espera van en el idioma de su última
respuesta.

Lo que el satélite dice por su cuenta va en el idioma en que contesta, con su voz. Con «Como le
hablen», en el primero en que le hablan (el español, si es uno de ellos). Son estas frases:

- el «Aviso: …» de alarmas y temporizadores («Reminder: …», «Rappel : …», «Promemoria: …»);
- el comienzo de los avisos de las reglas («Aviso para Ana: …»), aunque el texto del aviso va tal
  como se escribió;
- los avisos de los enchufes («La lavadora ha terminado»);
- sus frases para cuando no hay conexión, saldo o voz (`comun/own-words.ts`). Cada satélite las
  graba otra vez al cambiar de idioma.

Para esto hace falta la imagen del satélite de la versión 2.183 o posterior, que avisa a Seilide con
`x-satelite-puede: idiomas`. Una anterior lo sigue diciendo todo en español. «Compañía» pregunta
siempre en español.

## Con la música de la casa (Snapcast)

Para que la música de jellycartoon suene también en esta habitación, el satélite lleva su propio
cliente de Snapcast: basta poner la IP del snapserver de la casa (con su puerto si no es 1704) en
Seilide, junto al satélite, en **Ajustes → Familia → «Satélites de voz» → Música (snapserver)**.
Se le dice al momento, sin tocar la Raspberry; vacío, sin música.

Suena por el mismo altavoz que la voz (`SPEAKER`), o por otro con `SNAPCLIENT_SOUNDCARD`. Si
la Raspberry tenía el `snapclient` de Debian, se quita, para que no suene dos veces:
`sudo systemctl disable --now snapclient`.

## La mezcla: voz, música y entrada

Una tarjeta de sonido USB deja sonar a un solo programa, y la del reSpeaker XVF3800 además solo
reproduce a 16 kHz, que para música no vale. Con `LINE_IN` o `ECHO_REFERENCE` en el `.env`, el
satélite lo mezcla todo él (#373): su voz, la música de la casa y la entrada suenan juntas, a 48 kHz,
por los altavoces de `SPEAKER` (una tarjeta buena, como la Behringer UCA222 por su salida RCA), y al
reSpeaker le llega solo una copia en mono, para restarla de lo que oye: así se le puede hablar con
música alta, y con `BARGE_IN=1` también mientras contesta. Nada va enchufado al jack del reSpeaker.

Mezcla con lo que trae ALSA (`satellite/asound.conf`, `satellite/src/mix.ts`): todo suena en
`dmix` sobre la tarjeta de bucle del kernel, y `alsaloop` lleva lo mezclado a los altavoces y al
reSpeaker, corrigiendo la diferencia de reloj entre tarjetas. La tarjeta de bucle se carga en la
Raspberry, una vez:

```sh
echo snd-aloop | sudo tee /etc/modules-load.d/snd-aloop.conf
sudo modprobe snd-aloop
```

Por ejemplo, con el reSpeaker de micrófono y el PC del salón entrando por la Behringer:

```sh
MIC="plughw:CARD=Array"
MIC_RATE="16000"
MIC_CHANNEL="0"
SPEAKER="plughw:CARD=CODEC"
ECHO_REFERENCE="plughw:CARD=Array"
LINE_IN="plughw:CARD=CODEC"
```

Con la referencia, el satélite sigue oyendo mientras habla: dice la frase al oír la palabra
(«¿Sí?», si la familia la quiere, Ajustes → Familia → Satélites de voz) sin dejar de escuchar, y
la orden dicha encima no se pierde. Sin ella, pita.

Mientras escucha y contesta, el satélite baja 18 dB la entrada y la música de la casa que suena en
él (sus controles «Entrada» y «Musica» en ALSA), como la casa baja el mpv del salón. La música baja
solo en ese satélite: el resto de la casa sigue sonando igual. Una tarjeta con escucha directa (la UCA222, su interruptor de monitor)
la pasa además tal cual a su salida, sin el satélite: ni baja ni se le resta al micrófono. Se apaga,
y queda solo lo que manda el ordenador; si suena flojo, su volumen al máximo
(`amixer -c CODEC sset PCM 100%`).

Si antes un servicio de la Raspberry llevaba esa entrada a los altavoces (`alsaloop` en
`~/.config/systemd/user/`), se para, que la tarjeta ya es del satélite:
`systemctl --user disable --now pc-salon`.

### Altavoces en Seilide

El satélite también vigila ese snapserver por su control (WebSocket en el 1780) y le cuenta a
Seilide lo que suena y dónde, sin direcciones (`satellite/src/snapcast-control.ts`, #751). Desde
Altavoces, Seilide le pide solo esto: silenciar o activar un grupo, el volumen de un altavoz y,
si la fuente lo permite, pausa, seguir, siguiente, anterior y parar. Nada más pasa: el control de
snapserver no pide contraseña, y alguno de sus métodos haría arrancar un programa en esa máquina.

## Los enchufes, por el satélite

Los enchufes Shelly no se conectan a Seilide, sino al satélite (#643): su WebSocket de salida apunta
a `ws://<IP-del-satélite>:8790/enchufe/<su-clave>`. El satélite abre otro a Seilide por cada enchufe:
lo que dice el enchufe sube tal cual, y de lo que Seilide le pide al enchufe solo baja una lista
cerrada (`satellite/src/relay.ts`):

- leer: `Shelly.GetDeviceInfo`, `Wifi.GetStatus`, `Switch.GetStatus`, `Sys.GetConfig`, `Schedule.List`;
- encender y apagar: `Switch.Set`, con temporizador de hasta un día;
- sus horarios: `Schedule.Create` solo con `Switch.Set` dentro, y `Schedule.Delete`;
- su zona horaria (`Sys.SetConfig` con `location.tz` y nada más);
- dejar de conectarse al quitarlo (`Ws.SetConfig` con `enable: false`) y reiniciarse.

Lo demás (scripts, configuración, otra dirección, contraseña, actualizaciones) no baja: el satélite
contesta a Seilide con un error 403 y lo anota en su registro. Así, si alguien entrara en Seilide,
podría encender y apagar, pero no meter un script en el enchufe ni llevárselo a otro servidor.
Shelly no pide contraseña en su WebSocket de salida, por eso la lista es lo que lo protege.

El satélite también lee los vatios que suben (#651): con la misma cuenta que Seilide
(`comun/plug-watch.ts`), sabe cuándo empieza y acaba un ciclo de cada enchufe («cuando acabe la
lavadora»), y lo anota en su registro. Es el primer paso para que cumpla él las reglas de enchufes,
también sin internet.

### Las reglas de enchufes, en el satélite (#651)

Las reglas que el satélite puede mirar él solo (encender o apagar un enchufe suyo cada día a una
hora, un día a una hora, o cuando un enchufe suyo empieza o acaba un ciclo, sin condiciones), y las
que le pide Seilide (más abajo), las
guarda en `/data/reglas.json` (`satellite/src/rules.ts`). Seilide se las ofrece como una lista
entera, con una versión que solo sube (`comun/plug-rules.ts`), en sus avisos:

- **Firmada** por un aparato dado de alta en él (**Enchufes → Reglas en los satélites → Firmar**,
  `Satelite.Reglas`): la toma aunque llegue tarde, porque lo que la protege es su versión, no su hora.
- **Dicha al propio satélite**, sin firma: solo si acaba de oír él mismo una orden (menos de
  2 minutos), y solo añadiendo o quitando reglas de sus enchufes, nunca cambiando una que ya tiene.

Con su latido le dice a Seilide su huella y la versión que tiene. En cuanto la tiene, **las cumple
él** (`satellite/src/rule-runner.ts`) y Seilide deja de mirarlas:

- **Sin internet**: el enchufe sigue conectado al satélite aunque se caiga Seilide; el satélite
  vuelve a intentarlo él solo (de 5 s a 1 minuto) y, al volver, le manda el estado entero del
  enchufe (`Shelly.GetStatus` como `NotifyFullStatus`).
- **La hora**: las de una hora, solo con el reloj comprobado con el de Seilide (la cabecera `Date`
  de sus respuestas) desde que arrancó. Una Raspberry no tiene reloj con pila: tras un corte de luz
  sin internet arrancaría con la hora en que se apagó. Las de un ciclo no necesitan reloj.
- **Una vez cada una**: lo hecho se guarda, también entre reinicios. Con más de 5 minutos de
  retraso se deja; un encargo, se cuenta como perdido y Seilide lo pausa.
- **El candado, la pausa y el calentón** de cada enchufe se los dice Seilide sin firmar
  (`plugGuards`), porque solo sirven para no hacer: con candado o en pausa no se toca, y durante el
  calentón no se pone temporizador, como en Seilide. Sin internet, vale lo último que supo.
- **Lo que hizo, o por qué no**, se lo cuenta a Seilide (`/api/satelite/reglas`), que lo apunta como
  lo suyo (Buzón, «Última vez»). Sin internet, lo guarda y lo cuenta al volver; un fallo contado más
  de media hora tarde solo se apunta, no avisa al móvil.
- **Un encargo hecho** sale de su lista sin firma, pero solo si lo hizo él mismo.

**Las que dependen de algo que solo sabe Seilide** (una condición, como «si va a helar», o un
momento como «cuando llegue a casa» o el ciclo de un enchufe de otro satélite) también van en la
lista firmada, marcadas `asked`. El satélite no las cumple solo: Seilide mira si se cumplen y le
pide «cumple la regla N» (`Satelite.Cumple`, sin firma, por la conexión de ese enchufe). El
satélite hace lo firmado (qué enchufe, encender o apagar, cuánto rato), y solo si es su momento
tal como lo ve él:

- **A una hora**: entre su hora y 5 minutos después, con el reloj comprobado.
- **Al empezar o acabar un ciclo**: si ha visto él mismo ese ciclo hace menos de 5 minutos.
- **Un momento que solo sabe Seilide**: como mucho 4 veces al día, con al menos 30 minutos entre
  una y otra.

Cada momento, una vez; el candado y la pausa la paran igual. Así, un Seilide en el que alguien
entrara solo podría elegir cuándo, dentro de esos límites, nunca qué ni dónde, y ya no hace falta
el permiso «Seilide puede hacerlo solo» para ellas. Sin internet no se cumplen, porque nadie sabe
si se cumplen sus condiciones.

**El calentón, la pausa y «esta tarde no»** de los horarios de un enchufe (fase 5) van en la firma
de sus horarios (`Satelite.Horarios` con `plan`): los horarios de un día normal y, con su fin,
la pausa, el calentón (sin horarios hasta que acaba) y «esta tarde no» (sin los de encender
mientras dura). El satélite lo guarda y pone él los horarios como toque, también cuando acaba el
calentón o el «esta tarde no», sin Seilide ni internet (lo mira cada 30 segundos, con el reloj
comprobado). Si se reinicia o el enchufe se reconecta, los vuelve a poner como toque ahora.

Lo que se dice sin firmar, como una pausa o un «esta tarde no» por voz, llega en `plugGuards`, y en
los horarios **solo quita los de encender**: no enciende, no apaga y no deja nada encendido.
Quitar una pausa sin firmar no hace calentar el termo: para eso hay que firmar. Si Seilide pone los
horarios él (con el permiso «Seilide puede hacerlo solo»), el satélite olvida el plan firmado.

Al darlo de alta (**Enchufes → Buscar enchufes → Añadir**), el satélite le pone también una
contraseña suya, para que nadie más en la wifi lo cambie desde su página. Se guarda solo en el
satélite (`/data/enchufes.json`, en su volumen) y no se manda a Seilide. Los enchufes que ya iban
directos a Seilide lo dicen en su tarjeta, con **Pasar al satélite**. Con un satélite en la familia,
no hay forma de añadir un enchufe a mano, directo a Seilide.

### Órdenes firmadas por aparato (fase 2)

Lo que cambia un enchufe (encender, apagar, el temporizador, los horarios, la hora) necesita además
la firma de un aparato dado de alta en el satélite. Sin firma, solo baja en los enchufes con el
permiso **«Seilide puede hacerlo solo»** (horarios, reglas, voz, pausa), que también se cambia con
una orden firmada. Leer el estado baja siempre. Además, como mucho 30 órdenes por minuto y enchufe.

- **El aparato**: el navegador crea su par de claves ECDSA P-256 con WebCrypto, con la privada no
  exportable, en su IndexedDB (`seilide-enchufes`). Cada orden es un JSON con el satélite, el
  aparato, el enchufe (su id de Shelly), el método, sus parámetros, la hora y un nonce. El aparato
  la firma y Seilide la pasa tal cual (`Satelite.Firmada`). El satélite comprueba la firma, que sea
  para él y para ese enchufe, que tenga menos de 2 minutos y que no la haya visto antes. Luego
  aplica la misma lista de siempre.
- **El alta**: «añade un aparato», dicho al satélite (solo vale si acaba de oír él mismo una orden),
  o la `ALTA_CLAVE` en su página, abre el alta 5 minutos. En el móvil, dentro de la wifi, se abre
  `http://<IP-del-satélite>:8790/alta`, se copia el código y se pega en **Enchufes → Este aparato**.
  El código no sale del móvil. A Seilide solo va la clave pública con un HMAC hecho con el código.
  El satélite contesta firmado, y el móvil comprueba esa firma con la huella que va en el código.
- **Los horarios y la pausa**, sin el permiso: al cambiarlos en Enchufes, Seilide le dice al aparato
  qué tiene que hacer el enchufe (apagarlo por la pausa o encenderlo durante el calentón, y su lista
  de horarios). El aparato lo firma (`Satelite.Horarios`) y el satélite lo hace todo seguido: borra
  los horarios suyos o de Seilide que solo encienden o apagan, y crea los nuevos. Lo que Seilide hace
  solo a su hora (acabar el calentón, el fin de «que no se encienda esta tarde»), las reglas y la
  voz siguen necesitando el permiso. Al configurar un enchufe, el satélite le pone también la zona
  horaria de su `TZ`. Una noche «de 1:00 a 5:00 en vez de su horario» (#741) va en el plan como
  `window`: dos horarios de ese día, con el día y el mes en el cron, que el satélite quita al
  acabar. Solo se manda cuando la hay. Un satélite anterior rechaza el plan que la lleva, así que
  hay que actualizarlo para usarla.
- **Lo que guarda el satélite** (`/data/seguridad.json`): su propia clave, los aparatos y los
  permisos. La página `/alta` los lista. Desde su página, quitar un aparato solo se puede con el
  alta abierta. El propio aparato también puede irse, con «Quitar este aparato del satélite» en
  Enchufes: firma `Satelite.Olvidar` (sin enchufe) y el satélite solo quita al que lo firma.
- **Cada código, un aparato**: el alta se cierra al usarla, o a los cinco minutos. Para otro, se
  vuelve a pedir. La página de Enchufes enlaza la del satélite, que manda su dirección con el latido.
- **Un aparato perdido o robado** (#657): «bloquea los enchufes», dicho al satélite, se acepta con
  la misma condición que el alta (que acabe de oír él mismo una orden), porque solo quita poder.
  Mientras dura, el satélite no acepta ninguna orden firmada ni reglas nuevas, y Seilide no puede
  encender ni apagar nada aunque tenga el permiso. Lo que ya tenía (sus horarios y sus reglas) sigue
  funcionando, y un aparato puede seguir quitándose a sí mismo. Se guarda en `seguridad.json` y
  sobrevive a un reinicio. Se desbloquea solo en su página, con el alta abierta. Cada satélite
  tiene su propio bloqueo: si hay dos con enchufes, hay que decírselo a los dos.
- **«Administra los aparatos»** abre la misma ventana, pero su página enseña primero la lista, con
  «Quitar», «Quitar todos», «Quitar a Seilide el permiso» y «Desbloquear». El código de alta solo
  sale con «Dar de alta uno nuevo». La `ALTA_CLAVE` también la abre así. Al quitar el aparato que
  firmó las reglas, se quitan todas, también las que se añadieron después por voz, porque no se
  distinguen. La versión no baja, así que una lista firmada antes no puede volver.

Lo que no cubre: el JavaScript de la app lo sirve Seilide. Un Seilide hackeado podría servir uno que
firme órdenes con la clave del aparato mientras la app está abierta. Por eso los límites los pone
el satélite, y no el aparato.

El satélite tiene que estar en la misma red que los enchufes. Conviene darle una IP fija (una reserva
en el router), porque los enchufes guardan esa IP.

## El DNS de la casa (AdGuard Home)

Opcional, y solo en **uno** de los satélites (#355): que esa Raspberry, siempre encendida, sea el
DNS primario de la casa, con el PC del salón de secundario. Así apagar o actualizar el salón no
deja a nadie sin internet, y el nombre de la casa se resuelve dentro a la IP del salón.

1. IP fija para la Raspberry: una reserva en el router.
2. Que nada use ya el puerto 53 en ella: `sudo ss -lntup 'sport = :53'` no tiene que dar nada.
3. En su `.env`, `COMPOSE_PROFILES="dns"`, y `docker compose -f compose.prod.yaml up -d`.
4. `http://<IP-de-la-Raspberry>:3000`: el asistente de AdGuard. En él, deja la web en el
   puerto **3000** (el único publicado) y el DNS en el 53.
5. **Filtros → Reescrituras DNS**: el nombre de la casa (el de `ORIGIN`, sin `https://`) → la IP
   del salón. La misma regla que en el DNS del salón, si lo tiene: los dos tienen que contestar
   lo mismo, porque los aparatos preguntan a uno u otro.
6. Comprobar desde otro equipo, antes de tocar el router:
   `nslookup <nombre-de-la-casa> <IP-de-la-Raspberry>` (la IP del salón) y
   `nslookup google.com <IP-de-la-Raspberry>`.
7. En el router, el DHCP: DNS primario la Raspberry, secundario el salón. Los aparatos lo cogen
   al renovar la IP (apagar y encender el wifi lo adelanta).

Nada lo actualiza solo: una versión nueva de AdGuard se cambia a mano en `compose.prod.yaml`, para que
una actualización de noche no deje la casa sin DNS.

## Mientras se desarrolla

`compose.yaml` lo construye desde este repositorio en la propia Raspberry, desde el PC:

```sh
DOCKER_HOST=ssh://clientpi.local docker compose -f satellite/compose.yaml up --build -d
```

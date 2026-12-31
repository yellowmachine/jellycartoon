---
title: 'Juegos'
---

Un experimento (#176): juegos retro en la Vista TV, con
[EmulatorJS](https://emulatorjs.org) (GPL-3.0) en el navegador y un mando de juego. Con
`HOST_GAMES_DIR="/ruta/a/las/roms"` en el `.env` se monta de solo lectura y aparece la tarjeta
Juegos en `/tv`; en desarrollo se usa `GAMES_DIR`. También se pueden abrir en
[RetroDECK](#retrodeck), en el PC de la pantalla.
`install.sh` lo pregunta. En una Raspberry conectada a la tele, sin PC: ver
[Una sola Raspberry](/tecnica/casa/raspberry/).

- Una carpeta por consola, cada una con su emulador: `nes`, `snes`, `gb`, `gbc`, `gba`,
  `mastersystem` y `megadrive`. Las demás no salen. Los juegos pueden ir tal cual o en `.zip` o `.7z`.
- Las recreativas, en `arcade`, con FinalBurn Neo: sus `.zip` con el nombre corto de FBNeo
  (`sf2.zip`), mejor de un romset no fusionado (cada `.zip` con todo lo suyo) y de su versión
  1.0.0.3, la del núcleo de EmulatorJS. La BIOS que necesiten (`neogeo.zip` para Neo Geo), en la
  misma carpeta: no sale en la lista y se le pasa al juego que la usa. Los nombres completos salen
  de la lista de juegos de FBNeo, que se baja una vez de GitHub (13 MB) y se guarda en
  `HOST_DATA_DIR/juegos`.
- También en el navegador (#405), para adultos: `/juegos`, con las mismas consolas, partidas,
  cartuchos y tiempo de juego que en la tele. Se empieza tocando «Iniciar juego», porque el sonido
  necesita un toque. Va sin shaders, porque en un móvil pueden ralentizar el juego. El botón «Menú» abre el mismo menú, sin «Imagen», y «Pantalla completa» sale
  donde el navegador la tenga. En una pantalla táctil, los botones en pantalla salen solo si no hay
  mando conectado. La pantalla no se apaga mientras se juega. Steam y RetroDECK no, porque se abren en
  el PC del salón.
- En Seilide (#405), la sección Juegos, apagada hasta encenderla en Ajustes → Familia → Secciones,
  con una casa conectada y solo para adultos. Las ROM se quedan en casa: Seilide pasa lo que pide el
  juego por `/api/juegos/…` a `/api/v1/juegos/…` de la casa, en nombre de la persona (que tiene que
  tener el mismo email en las dos), y las partidas son las de la tele. Sin RetroDECK, Steam ni
  cambiar shaders; los botones del mando y las estadísticas se cambian y se ven en la casa.
- En `/tv/juegos`, una tarjeta por consola; dentro, sus juegos en cuadrícula, cada uno con su
  carátula. Con más de 60 juegos salen además sus primeras letras (`#`, números y signos), y los
  juegos van apareciendo al bajar. En `/juegos`, en la casa y en Seilide, también un buscador por
  cualquier parte del título; la letra o lo buscado queda en la dirección (`?letra=M`,
  `?buscar=manic`).
- Las versiones de un juego (otra copia, sin protección, con trucos, otro idioma, un archivo por
  disco) salen en la lista una sola vez, con la más normal, en español si la hay; las demás, en la
  página del juego, en «Otras versiones». Se distinguen por las marcas del nombre, de
  [TOSEC](https://www.tosecdev.org/tosec-naming-convention) o No-Intro. En Amstrad y Spectrum, dos
  juegos con el mismo título y distinta editora son distintos. Cambiar de disco jugando no se puede.
- Favoritos, de cada persona: se marcan con «Favorito» en la página del juego, en la Vista TV y en
  `/juegos`. Con alguno, salen en la tarjeta «Favoritos», la primera, los de todas las consolas
  juntos: delante, los últimos a los que se ha jugado; después, los últimos marcados. En la lista de
  su consola llevan una estrella. Se marca el juego, no el archivo: vale para todas sus versiones, y
  la tarjeta abre la que se marcó. Si el archivo ya no está, no sale, pero la marca se guarda (tabla
  `game_favorite`). Steam no tiene, y en Seilide no salen.
- En los juegos de Amstrad y Spectrum funcionan a la vez el mando, con las teclas de cada juego, y
  un teclado, cuyas teclas van tal cual al ordenador emulado.
- Un disco de Amstrad arranca solo si está claro con qué archivo: el único que hay, el único `.BAS` o
  el único que se puede ejecutar (`amstrad-disk.ts`, que lee el disco como CrocoDS). En los demás sale
  la lista, y siempre con Menú → Elegir archivo.
- Esa lista es de CrocoDS y solo atiende al
  mando. En el navegador, las flechas e Intro hacen de su cruceta y su A hasta que se elige uno (y
  otra vez al reiniciar). En la Vista TV no: allí, OK abre el menú del juego. Al cargar una partida
  con la lista delante, se cierra sola.
- CrocoDS emula un Amstrad con teclado francés, sin opción para cambiarlo. Los números de la fila de
  arriba se mandan con Shift, que es como los escribe ese teclado. Además suelta 2, 3, 6, 7 e Intro en
  cada fotograma si no están pulsados X, Y, L2, R2 y Start, así que se pulsan a la vez. Las letras siguen a la francesa
  en los juegos que leen la letra y no la posición (A por Q, Z por W).
- Con varios mandos, el jugador 1 es el primero que el navegador reconoce como mando normal (el
  mapeo «standard» de la Gamepad API), aunque antes haya un joystick de vuelo o un teclado que se
  anuncia como mando. Sin ninguno así, el joystick de Atari; después, los demás. El primero que
  pulsa algo al empezar pasa a ser el jugador 1, por si hay otro conectado que nadie usa. Se cambia
  en el menú de mandos del emulador.
- El mando principal, para toda la casa, en `/juegos/mando-principal` y, en la Vista TV, en
  `/tv/juegos/mando-principal` (abajo, en Juegos): uno para todos los juegos y otro por consola, que
  manda sobre el general. Sin elegir, «Automático», lo del punto anterior. La página enseña los
  mandos conectados en ese dispositivo e ilumina el que se pulsa. El navegador no enseña un mando
  hasta que se pulsa un botón en él.
  - El principal pasa a ser el jugador 1 en cuanto pulsa algo, aunque otro haya empezado antes, y
    ninguno se lo quita. Que esté conectado no basta: el receptor de un joystick sigue ahí con el
    joystick en un cajón. Si se desconecta, se vuelve a lo automático hasta que vuelva a pulsar.
  - Lo que se elija en el menú de mandos del emulador manda durante esa partida.
  - Se aplica al empezar cada juego. No cambia qué mando mueve la Vista TV, ni RetroDECK y Steam,
    que llevan los suyos, ni Seilide.
  - Se guarda en la tabla `game_gamepad` por su modelo, el `vendor:product` de USB (`0e6a:4011`), con
    su nombre; si el navegador no da esos códigos, por su `id` entero, que solo vale en ese
    navegador. Dos mandos del mismo modelo no se distinguen. Uno puede tener otro código según vaya
    por cable, con su receptor o por Bluetooth, o según su modo: se elige tal como se vaya a usar.
- El stick izquierdo hace también de cruceta en las consolas que no tienen sticks (EmulatorJS solo
  les da la cruceta).
- El joystick inalámbrico Atari CX de Retro Games (receptor USB `0e6a:4011`) funciona en los juegos
  y en la Vista TV: la palanca se mueve y su botón es OK. En Atari 2600, los dos primeros botones de
  un joystick son Fuego. No tiene Select ni Reset, y muchos juegos de Atari no empiezan hasta pulsar
  Reset: con otro mando (Start), o en un teclado con Supr (Reset) y V (Select). Supr es el Start de
  todas las consolas; Intro también, menos en la Vista TV, donde abre el menú del juego.
- En una pantalla táctil, los botones se esconden con un mando conectado, o al usar un teclado
  hasta que se toca la pantalla.
- Las imágenes vienen de las miniaturas de
  [libretro](https://docs.libretro.com/guides/roms-playlists-thumbnails/) (las de RetroArch), sin
  cuenta: la carátula al salir el juego en la lista de su consola, y la pantalla de título y una captura al abrir el juego.
  Se bajan de sus repositorios de [GitHub](https://github.com/libretro-thumbnails), porque
  `thumbnails.libretro.com` contestaba 404 a todo (diciembre de 2026). La lista de nombres de cada
  consola se lee una vez al día: vale el nombre exacto del fichero, como `Tetris (World).zip`, o el
  de otra versión con el mismo título. Se buscan solo las de los juegos que se ven, y la página
  dice cuántas lleva. Si GitHub pide esperar (su límite de consultas), no se le pide nada más hasta
  entonces, la página dice a qué hora sigue y, abierta, sigue sola. Se guardan en `HOST_DATA_DIR/juegos`.
- Cada juego tiene su página, con «Jugar» y lo que se sabe de él: la primera vez que se abre se
  busca en Wikidata entre los juegos de su consola (año, desarrolladora, género, modos, música) y
  se trae el resumen de la Wikipedia. Si hay dudas, la página pregunta cuál es.
- El fondo de esa página se elige en ella entre esas imágenes y la que se capture jugando:
  Play/Pausa en el mando mientras se juega la guarda y la pone de fondo, y otra pulsación la
  cambia. Sin elegir, es la pantalla de título.
- El juego ocupa toda la pantalla. Atrás en el mando a distancia lo cierra y vuelve a su página,
  e Inicio, a la Vista TV.
- OK en el mando a distancia, o Select y Start a la vez en el mando de juego, pausa el juego y abre
  su menú: Continuar, Guardar partida, Cargar partida, Reiniciar y Salir. Las partidas se guardan
  en el servidor, por persona (en `HOST_DATA_DIR/partidas`), con una imagen y la fecha; se pueden
  cargar desde cualquier dispositivo y borrar desde la lista. También salen en la página del juego,
  bajo su fondo: elegir una abre el juego en ese momento. En el menú, el mando de juego también
  sirve: la cruz, A y B.
- Lo que guarda el propio juego (la pila del cartucho: un Zelda, un Pokémon) también va al
  servidor, por persona (en `HOST_DATA_DIR/cartuchos`): cada minuto si ha cambiado y al salir del
  juego. Al empezar se juega con el de esa persona, aunque otra haya jugado antes en ese navegador.
  El que ya hubiera en el navegador antes de esto se sube como de quien juegue primero.
- Fuera de los juegos, el mando de juego sirve en toda la Vista TV como el mando a distancia: la
  cruceta (o el stick) se mueve, A es OK, B es Atrás, Start es Inicio y Select el micrófono. No
  llega a mpv: con una película o un capítulo delante, el navegador no lo lee.
- En la lista de una consola y en Favoritos, con arriba o abajo pulsado más de tres segundos se avanza
  de tres en tres filas (`data-tv-fast`), con el mando a distancia y con el de juego.
- El mando de juego se reconoce por udev, y el Chromium de Flatpak no lo ve sin
  `flatpak override --user --filesystem=/run/udev:ro org.chromium.Chromium`, que pone
  `scripts/pantalla.sh`. Luego hay que cerrar Chromium y abrirlo, y pulsar un botón del mando en el
  juego: hasta entonces el navegador no lo muestra.
- Estadísticas de cada persona: cuánto ha jugado (sin contar pausas ni el menú), a qué y cuándo,
  en `/tv/juegos/estadisticas` y en la sección Juegos de la app completa; en la página de cada
  juego, el total y la última vez. Solo con «Guardar historial» activado en Ajustes.
- EmulatorJS se carga de su CDN, en la versión 4.2.3: el salón necesita internet para jugar.
- Los botones del mando de juego, a gusto de cada persona y por consola, en la sección Juegos de
  la app completa (`/juegos/mando`): sobre un dibujo del mando se toca un botón y se elige qué hace
  en los juegos de esa consola; si eso ya lo hacía otro, se intercambian. Se aplican al empezar
  cada juego, por encima de lo que se cambie en el menú de EmulatorJS. La cruceta, los sticks y
  Select + Start para el menú no cambian.
- Con aire de recreativa (`.retro` en `layout.css`): títulos y consolas en Press Start 2P y los vídeos
  como en una tele de tubo. En la Vista TV, además, el color de cada consola (`console-colors.ts`) en
  lo que tiene el foco y una rejilla al fondo. Los nombres de los juegos, con la letra de siempre.
- Vídeos de los juegos (#817): unos segundos sin sonido, que salen en la tarjeta al quedarse en ella
  casi un segundo (con el foco o, fuera de la Vista TV, con el ratón encima) y en el fondo de su
  página. Solo en la casa:
  en Seilide no. Los de Steam, tampoco. Quien pide menos movimiento en su dispositivo no los ve.
  - Se piden por lotes en `/juegos/videos`, por consola y cuántos, con pausa, y uno, dos o cuatro a
    la vez. Cada juego sale una vez, con la versión de la lista. Van con la prioridad más baja.
  - `scripts/game-clip.ts` juega solo 90 segundos, sin pantalla y más rápido que en tiempo real,
    pulsando los botones; si así no se mueve casi nada, otra vez sin tocar nada, por si enseña una
    demo. Se guardan los 10 segundos que más se mueven a partir del 20. Si no se mueve nada, no hay
    vídeo.
  - Los emuladores se bajan la primera vez de
    [los de libretro](https://buildbot.libretro.com/nightly/linux/), los de RetroArch, a
    `HOST_DATA_DIR/juegos/emuladores`. No van en la imagen: algunos no permiten un uso comercial.
  - Al jugar en la Vista TV o en un ordenador, a los dos minutos se graban 10 segundos, una vez por
    juego, y sustituyen al automático. En el menú del juego, «Grabar vídeo para la tarjeta» graba
    otro cuando se quiera. El vídeo es de la casa, no de cada persona.
  - Se guardan en `HOST_DATA_DIR/juegos/<id>/clip.mp4`, de 1,5 MB como mucho.
- Los shaders (cómo se ve la imagen: tele de tubo, suavizada o los píxeles tal cual), para toda la
  casa, en `/juegos/shaders`: uno para todos los juegos, otro por consola y otro por juego; manda
  el más cercano. Se aplica al empezar cada juego, por encima de lo elegido en el menú de
  EmulatorJS. El del juego también se elige jugando, en su menú (OK o Select + Start) →
  «Imagen»: al moverse por la lista se ve en el juego, A lo guarda y Atrás lo deja como estaba.
- No está para los peques.

## Steam

Los juegos instalados en el Steam del PC de la pantalla salen en `/tv/juegos`, en la tarjeta
Steam, y se abren allí en Big Picture. Con Steam nativo (no el Flatpak), en el `.env`:

```sh
HOST_STEAM_DIR="/home/yo/.local/share/Steam"
```

y `docker compose -f compose.prod.yaml up -d`. En desarrollo, `STEAM_DIR` con esa ruta y
`STEAM_SOCKET` con el socket.

- La lista sale de los propios ficheros de Steam, de solo lectura: un `appmanifest_<appid>.acf`
  por juego instalado en `steamapps`, y las carátulas de su biblioteca en
  `appcache/librarycache`. No se monta nada más de Steam (su configuración, sus cuentas). Solo la
  biblioteca principal: los juegos de otros discos no salen.
- Proton y los Steam Linux Runtime también son «apps» instaladas, pero no tienen carátula en la
  biblioteca, y así se quedan fuera. Ubisoft Connect Services sí la tiene y sale.
- Para abrirlos, `scripts/pantalla.sh` instala en ese PC un socket de systemd del usuario
  (`deploy/jellycartoon-steam.socket`) en `HOST_DATA_DIR/steam.sock`, junto al de mpv. Por cada
  juego elegido arranca `jellycartoon-steam@.service`, que con `deploy/jellycartoon-steam.sh`
  (instalado en `~/.local/bin`) abre con `xdg-open` las direcciones de Steam
  `steam://open/bigpicture` y `steam://rungameid/<appid>`. Steam corre en su propia unidad, no en
  esta. Si Steam no estaba abierto, abre primero Big Picture y manda el juego cuando ya está
  arriba (las dos a la vez arrancan dos Steam y el juego se pierde).
- El primer recuadro, «Big Picture», abre solo Big Picture, sin juego, para la biblioteca y la
  tienda de Steam: el socket recibe `bigpicture` en vez de un appid. Tras cambiar el script, vuelve
  a pasar `scripts/pantalla.sh`.
- Con Big Picture delante, la Vista TV deja de leer el mando de juego: solo lo lee con el foco.
- Al salir del juego queda Big Picture en la tele; el botón de encendido del mando vuelve a la
  Vista TV.
- Cada juego listado se guarda en la tabla `steam_game` por su appid, para poder ponerle
  etiquetas más adelante (los juegos infantiles para los peques).
- No está para los peques, y el tiempo de juego no se cuenta todavía.
- Si no abre nada: `systemctl --user status jellycartoon-steam.socket` y
  `journalctl --user -u 'jellycartoon-steam@*'` en ese PC, y el Registro de la app.

## RetroDECK

Los juegos de `HOST_GAMES_DIR` también se pueden jugar en
[RetroDECK](https://retrodeck.net) en el PC de la pantalla, en vez de en el navegador: con su
Flatpak (`net.retrodeck.retrodeck`) instalado allí, la página de cada juego tiene
«Jugar en RetroDECK», y `/tv/juegos`, una tarjeta RetroDECK al final que lo abre sin juego, con
su propio menú (ES-DE).

- Para abrirlos, `scripts/pantalla.sh` instala en ese PC un socket de systemd del usuario
  (`deploy/jellycartoon-retrodeck.socket`) en `HOST_DATA_DIR/retrodeck.sock`, junto al de Steam,
  y `jellycartoon-retrodeck@.service`, con la carpeta de las ROMs (la que la app monta en
  `/games`). Solo si RetroDECK está instalado y hay `HOST_GAMES_DIR`. La app ofrece el botón y la
  tarjeta solo mientras está el socket. En desarrollo, `RETRODECK_SOCKET` con el socket.
- La app manda la carpeta de la consola y el fichero (`snes/Tetris (World).sfc`), o `retrodeck`
  para la tarjeta, y `deploy/jellycartoon-retrodeck.sh` (en `~/.local/bin`) lo abre con la línea
  de comandos de RetroDECK, `flatpak run net.retrodeck.retrodeck -s <sistema> <rom>`. Solo
  acepta una consola conocida y un fichero de su carpeta.
- El sistema de ES-DE es el nombre de la carpeta, salvo `arcade`, que es `fbneo` (el `arcade` de
  ES-DE es MAME). ES-DE elige el emulador: el que tenga elegido para ese sistema o ese juego y, si
  no, el primero, con RetroArch y sus núcleos, que vienen con RetroDECK (Mesen para NES, Snes9x,
  Gambatte, mGBA, Genesis Plus GX y FinalBurn Neo).
- Las partidas guardadas, la pila del cartucho, los mandos, los shaders y el menú son los de
  RetroDECK, no los de la app: no se comparten con el navegador. Tampoco se cuenta el tiempo de
  juego.
- Al salir del juego vuelve a verse la Vista TV en Chromium.
- No está para los peques.
- Si no abre nada: `systemctl --user status jellycartoon-retrodeck.socket` y
  `journalctl --user -u 'jellycartoon-retrodeck@*'` en ese PC, y el Registro de la app.

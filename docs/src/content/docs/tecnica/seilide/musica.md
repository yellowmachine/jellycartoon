---
title: 'Música'
---

La de casa (#253), con las mismas pantallas que jellycartoon: Álbumes (por álbum o por artista, con
su buscador), cada álbum, cada artista y Listas. Todo se pide a casa por el túnel: el catálogo, las
listas (que se cambian aquí como allí, en nombre de quien lo hace) y el Modo DJ, cuyo locutor
escribe y lee la casa con su clave y su Piper, y cuyas configuraciones guardadas son las de cada uno
allí. Las canciones, las portadas y lo que dice el locutor, directos de casa con un pase firmado
(`/api/v1/musica/<pase>/…`); por eso las páginas de Música se dibujan solo en el navegador: el pase
de cada uno no va en un HTML del servidor. Suena solo en el aparato; los altavoces de casa, por voz
(Hablar). El catálogo (escanear, portadas, títulos) se lleva en casa, en Gestión.

## Tu música (#534)

La música del propio bucket de la familia (S3, R2, Backblaze…), con o sin casa. El
bucket se guarda sellado con la clave de la familia (`music_source.bucket`, `family-secret.ts`),
como el almacenamiento de ficheros (#480); puede ser el mismo con otra carpeta. Al guardarlo se
comprueba que se puede listar y leer, y si las claves pueden escribir (se prueba a escribir un
fichero vacío y se borra): de solo lectura bastan para escuchar; para subir, no.

- **Índice** (`own-music.ts`, `own-music-read.ts`, `own-music-index.ts`): se listan las claves de la
  carpeta y de cada audio nuevo o cambiado (ETag y tamaño) se leen las etiquetas con
  `music-metadata` sobre `@tokenizer/range`: solo los rangos que pide, unas tres peticiones por
  fichero. La duración, de las cabeceras; la de un Ogg/Opus, de su última página. Sin etiquetas, el
  título sale del nombre («07 - Canción.mp3») y el disco de la carpeta. Los álbumes son
  (título, artista del álbum) en `own_album`; las pistas, en `own_track`, con RLS por familia. La
  portada, la imagen de la carpeta (`cover`, `folder`, `front`…, o la única que haya) por su clave,
  o la incrustada, guardada en el almacenamiento de la familia (área `musica`). Se lanza al guardar,
  con «Volver a buscar» y a medianoche (el reloj, sin esperarlo); una a la vez por familia
  (`scanning_since`, que caduca a los 30 minutos sin avanzar).
- **Subir** (#786, `/musica/tu-musica/subir`, los mayores): con tus, el protocolo abierto de subidas
  que se reanudan, y su almacén oficial para S3 (`@tus/s3-store`), en `own-music-upload.ts`; el
  navegador manda trozos de 8 MB a `/api/music/own/subir` y Seilide los pasa al bucket, que así no
  necesita CORS. Cada subida se hace aparte, en `.seilide-subidas/<uuid>` dentro de la carpeta de la
  música, y al completarse se copia a su sitio con la marca `subido-con: seilide` en sus metadatos:
  lo que va a medias no sale en el índice ni pisa lo que hay. Lo empezado y olvidado se borra a la
  semana. Suben los audios y la imagen que el índice tomaría como portada de cada carpeta
  (`own-music-files.ts`). El bucket se lee cuando llevan 20 segundos sin llegar trozos, y cada diez
  minutos si no paran (`own-music-upload-family.ts`). Bun anterior a la 1.4.0 daña lo que se sube:
  con uno así se rechaza (`comun/server/bun-uploads.ts`).
- **Portadas de MusicBrainz**: tras leer, los discos sin imagen en la carpeta ni dentro de sus
  canciones se buscan en MusicBrainz por título y artista (`musicbrainz.ts`, las mismas reglas de
  títulos que la casa, `comun/album-titles.ts`) y se baja su portada del Cover Art Archive, o la de
  otra edición; se guarda en el almacenamiento de la familia. Una cola para todo Seilide, una
  petición por segundo. Sin artista («Desconocido») no se busca: un título solo encuentra cualquier
  disco. El no encontrado queda en `no` y no se busca otra vez hasta «Buscar portadas otra vez».
- **Gestión** (`/musica/tu-musica/gestion`, quien administra): la fase (`leyendo`, `portadas`) con
  su progreso, las portadas por origen, los discos sin portada y los ficheros que fallaron
  (`music_source.failures`, los cien primeros).
- **Cambiar el nombre** de un disco (los mayores, en su página): `custom_title` y `custom_artist`
  en `own_album`, aparte de `title` y `artist`, que son los de las etiquetas y por los que se
  agrupan las pistas al leer; así una nueva lectura no lo deshace. Igual que las etiquetas, vuelve a
  null. Si su portada era de MusicBrainz o no se encontró, se borra y se busca otra vez con el nombre
  nuevo. Las portadas de MusicBrainz llevan la hora en su nombre, y la dirección de la portada su
  versión (`?v=`), para que el navegador no siga mostrando la vieja.
- **La pantalla**, la misma que Álbumes: `MusicLibrary.svelte` (buscador de artistas, álbumes y
  canciones con MiniSearch, vista por álbumes o artistas, mosaico de artistas), con su página de
  artista (`/musica/tu-musica/artista/<nombre>`). `MusicAlbum.cover`/`href` y
  `AlbumCover`/`AlbumGrid`/`TrackRows` aceptan su portada y su página.
- **Listas** (fase 2): `own_playlist` y `own_playlist_item` (posición; la pista borrada del bucket
  sale de sus listas por la clave ajena), de toda la familia, en `own-music-lists.ts`. Salen en la
  pestaña Listas cuando el bucket es la fuente. El «+» (`AddToPlaylist` con `endpoint`)
  añade por `/api/music/own/playlists`; su página (`/musica/tu-musica/listas/<id>`) reproduce,
  sube, baja, quita, renombra y borra. Una lista lleva solo canciones de una fuente.
- **Modo DJ** con una lista de Tu música: «🎙 Con DJ» en su página abre `DjDialog` sin biblioteca
  ni configuraciones guardadas (`library={false}`), con `playlist.own`; `dj.svelte.ts` pide entonces
  a `/api/music/own/dj` (`random`, `clip`) en vez de a la casa, y nunca a Snapcast. Seilide es el DJ
  (`own-music-dj.ts`): las canciones de la lista (`playlistBatch`, sin ALAC ni WMA), y la locución
  escrita con la clave y el modelo de voz de la familia y leída por Gemini TTS (las voces del DJ de
  la casa), a Ogg Opus con ffmpeg, guardada 12 h en el disco del contenedor y servida solo a su
  familia (`/api/music/own/dj/clips/<id>`). Sin clave, sin botón; si falla, esa vez sin locutor.
- **Escuchar**: cada pista entra en el reproductor con `src` = `/api/music/own/tracks/<id>`, que mira
  la familia y contesta un 302 a una URL prefirmada de 6 horas (con su `Content-Type`, por si el
  bucket dice `application/octet-stream`). El audio va del bucket al navegador; la dirección de la
  cola no caduca. Las portadas, igual en `/api/music/own/covers/<id>` (o desde el almacenamiento si
  es la incrustada). `MusicTrack.cover` y `MusicTrack.home` dan su portada y su álbum al reproductor.
- **En apps Subsonic** (#625): `/rest/<método>`, pública en `hooks.server.ts`, con el correo de la
  cuenta y una contraseña solo para apps (Ajustes → Para mí → Música en apps), que se guarda sellada
  entre los secretos de la persona (`user_secret`, `subsonic`): el protocolo manda
  `md5(contraseña + sal)`, así que hay que poder leerla. Solo los mayores de la familia, y solo GET.
  Los intentos fallidos se cuentan en memoria por dirección, y por dirección y cuenta
  (`subsonic/attempts.ts`); nunca solo por cuenta, que dejaría sin música a su dueño. Los métodos de
  mirar la biblioteca son los de la casa (`comun/server/subsonic/`). `stream`, `download` y la
  portada contestan un 302 a una URL prefirmada, sin guardar (`no-store`): el audio no pasa por
  Seilide. Los ids llevan `s-` delante, distintos de los de la casa, porque Tempus guarda sus
  descargas por el id de la canción sin decir de qué servidor. Sin listas, favoritos ni cola todavía.
- **Una fuente a la vez** (fase 3): Música enseña la casa o el bucket, no los dos, con las mismas
  tres pestañas (Álbumes, Listas, Carpetas). `music-source.ts` decide cuál (`current`): con las dos,
  lo que eligió la persona en Ajustes → Para mí (`family_member.music_source`, `casa` o `propia`;
  null, la casa); con una, esa. El layout de `/musica` lo lee y no pregunta nada a la casa si es el
  bucket; `/musica` y `/musica/carpetas` redirigen a `/musica/tu-musica` y
  `/musica/tu-musica/carpetas` (y al revés), y Listas carga solo las de esa fuente. Las páginas de
  un disco, un artista o una lista de cualquiera de las dos siguen abriéndose por su dirección.
  **Carpetas** del bucket (`ownFolder`, `folderView` en `own-music-index.ts`): las claves leídas,
  relativas a la carpeta de la música, sin volver a listar el bucket; `MusicFolderView` toma `href`
  y `listEndpoint`. La voz, con el bucket como fuente, no ofrece `search_music` ni `play_music` ni
  la biblioteca de casa (un satélite, siempre la casa).
- **Modo carretera**: la misma fuente que Música. Con el bucket no espera a la casa, los álbumes y las
  listas se piden con `?de=propia` (`road-music.ts`), y cada lista suya se puede poner con DJ. Las
  listas de casa guardadas en el aparato (#350) siguen saliendo, detrás.
- **Fuera por ahora**: sin conexión (#350, que ya salta las pistas con `src`), pedirla por voz, Snapcast y transcodificar. La cola guardada tampoco las lleva (se salta lo que
  tiene `src`).

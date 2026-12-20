#!/bin/sh
# Installs JellyCartoon in ~/jellycartoon on any x86_64 Linux with Docker (#103), or on a Raspberry
# (arm64) as a house without video: music, radio and podcasts (#378). It checks Docker,
# downloads compose.prod.yaml from main (the last release), asks the least it can, writes the .env
# with its secrets, starts it and says the address to open. Run it again whenever: a file that is
# already there is never overwritten, and with a .env it only starts what it says. The screen's
# part (mpv, the remote) is scripts/pantalla.sh; the rest, https://docs.seilide.app/tecnica/casa/produccion/
#
#   curl -fsSL https://raw.githubusercontent.com/yellowmachine/jellycartoon/main/install.sh | sh
#
# To try another branch's: JELLYCARTOON_REF, where compose.prod.yaml comes from, and IMAGE_TAG,
# the images' channel (written to the .env), e.g. main's latest images:
#   curl -fsSL https://raw.githubusercontent.com/yellowmachine/jellycartoon/main/install.sh |
#     IMAGE_TAG=latest sh
set -eu

ref=${JELLYCARTOON_REF:-main}
tag=${IMAGE_TAG:-}
base=https://raw.githubusercontent.com/yellowmachine/jellycartoon/$ref
dir=$HOME/jellycartoon
compose="docker compose -f compose.prod.yaml"

say() { printf '%s\n' "$*"; }
fail() {
	printf '\n✗ %s\n' "$*" >&2
	exit 1
}

# With `curl | sh` the script is stdin: the answers come from the terminal.
if ! (: </dev/tty) 2>/dev/null; then
	fail "Hace falta una terminal para contestar las preguntas. Ábrela y pega el comando ahí."
fi
exec 3</dev/tty

# ask <question> <default>: the answer, or the default if left empty.
ask() {
	if [ -n "$2" ]; then printf '%s [%s]: ' "$1" "$2" >&2; else printf '%s: ' "$1" >&2; fi
	read -r answer <&3 || answer=
	printf '%s' "${answer:-$2}"
}

# yes <question> <s|n>: true for a yes, with the default if left empty.
yes() {
	if [ "$2" = s ]; then hint=S/n; else hint=s/N; fi
	printf '%s [%s]: ' "$1" "$hint" >&2
	read -r answer <&3 || answer=
	case ${answer:-$2} in [sSyY]*) return 0 ;; *) return 1 ;; esac
}

secret() { openssl rand -hex 32; }

# The value of a variable in the .env, without its quotes.
env_value() { sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}\$/\1/p" .env | tail -n 1; }

say "Instalar JellyCartoon"
say "====================="
say

# --- What it needs -------------------------------------------------------------------------------

[ "$(uname -s)" = Linux ] || fail "JellyCartoon se instala en un ordenador con Linux."
# A PC (x86_64), the whole house; a Raspberry (aarch64), without video (#378): converting it is too
# much for it, and only music, radio and podcasts are left.
case $(uname -m) in
x86_64) music_only= ;;
aarch64 | arm64) music_only=1 ;;
*) fail "Este ordenador es $(uname -m): JellyCartoon funciona en PCs (x86_64) y Raspberry de 64 bits." ;;
esac
command -v curl >/dev/null || fail "Falta curl."
command -v openssl >/dev/null || fail "Falta openssl."

image=
if command -v rpm-ostree >/dev/null; then
	image=$(rpm-ostree status --booted --json 2>/dev/null |
		grep -o '"container-image-reference" *: *"[^"]*"' | head -1 | cut -d'"' -f4) || true
fi

if ! command -v docker >/dev/null; then
	case $image in
	*ublue-os/aurora:* | *ublue-os/aurora-nvidia*:*)
		# https://docs.getaurora.dev/dx/aurora-dx-intro, as tested in #103.
		fail "Este Aurora no trae Docker: hay que pasar a Aurora-DX, una vez. Paso a paso:
  1. En una terminal, escribe: ujust devmode
     Si pregunta por las aplicaciones de desarrollo o las fuentes, contesta que no: no hacen falta.
     Tarda unos minutos (descarga unos 4,5 GB).
  2. Reinicia el ordenador.
  3. En una terminal, escribe: ujust dx-group
     De los grupos que ofrece, elige solo «docker».
  4. Reinicia otra vez, y vuelve a pegar el comando de instalar."
		;;
	*ublue-os/bazzite*)
		fail "Este Bazzite no trae Docker: hace falta Bazzite-DX. Cómo cambiar de imagen:
  https://docs.bazzite.gg/Installing_and_Managing_Software/Updates_Rollbacks_and_Rebasing/rebase_guide/
Después, vuelve a pegar el comando de instalar."
		;;
	*)
		fail "Falta Docker. Cómo instalarlo: https://docs.docker.com/engine/install/
Después, vuelve a pegar el comando de instalar."
		;;
	esac
fi

if ! docker info >/dev/null 2>&1; then
	if systemctl is-active --quiet docker 2>/dev/null; then
		fail "Docker funciona, pero este usuario ($(id -un)) no puede usarlo. Para darle permiso:
  sudo usermod -aG docker $(id -un)
Después, cierra la sesión, vuelve a entrar y pega otra vez el comando de instalar."
	fi
	fail "Docker no está en marcha. Para arrancarlo (y que arranque solo al encender):
  sudo systemctl enable --now docker
Después, vuelve a pegar el comando de instalar."
fi

# compose.prod.yaml uses `configs` with `content`, from Compose 2.23.
version=$(docker compose version --short 2>/dev/null) || fail "Falta Docker Compose: https://docs.docker.com/compose/install/linux/"
major=${version%%.*}
minor=${version#*.}
minor=${minor%%.*}
if [ "$major" -lt 2 ] || { [ "$major" -eq 2 ] && [ "$minor" -lt 23 ]; }; then
	fail "Docker Compose $version es antiguo: hace falta la 2.23 o una más nueva."
fi

# The docker group is as good as root (https://docs.docker.com/engine/security/#docker-daemon-attack-surface).
if id -Gn | tr ' ' '\n' | grep -qx docker; then
	say "Aviso: $(id -un) está en el grupo docker, que puede hacer cualquier cosa en este ordenador."
	say "En tu casa vale. Si instalas en casa de otra persona, mejor con un usuario administrador"
	say "aparte, y que el suyo no esté en ese grupo («Instalar en casa de otra persona»):"
	say "  https://docs.seilide.app/tecnica/casa/produccion/"
	say
fi

# --- The files -----------------------------------------------------------------------------------

mkdir -p "$dir"
cd "$dir"
say "Carpeta: $dir"

if [ -e compose.prod.yaml ]; then
	say "Ya está compose.prod.yaml: no lo toco."
else
	curl -fsSL "$base/compose.prod.yaml" -o compose.prod.yaml.part
	mv compose.prod.yaml.part compose.prod.yaml
	say "Descargado compose.prod.yaml."
fi

if [ -e .env ]; then
	say "Ya está .env: uso el que hay, sin preguntar nada."
else
	say
	say "Unas preguntas (Intro deja lo que va entre corchetes)."
	say
	say "¿Cómo se llega a JellyCartoon?"
	say "  1. Solo en casa, con el nombre de este ordenador. Cada móvil, tablet u ordenador"
	say "     instala una vez un certificado (te digo cómo al final). Las teles, a menudo no pueden."
	say "  2. Con un dominio tuyo en Cloudflare (unos 10 € al año). No hay que instalar nada en"
	say "     ningún aparato. Hace falta un token de su API."
	mode=$(ask "Elige 1 o 2" 1)

	case $mode in
	2)
		domain=$(ask "El dominio (por ejemplo jelly.tudominio.es)" "")
		[ -n "$domain" ] || fail "Sin dominio no puedo seguir."
		say "El token de Cloudflare: My Profile → API Tokens, con Zone.Zone:Read y Zone.DNS:Edit sobre su zona."
		token=$(ask "Token" "")
		[ -n "$token" ] || fail "Sin token no puedo seguir."
		origin=https://$domain
		tls=cloudflare
		;;
	*)
		name=$(uname -n)
		name=${name%%.*}
		if [ -z "$name" ] || [ "$name" = localhost ]; then
			fail "Este ordenador no tiene nombre. Ponle uno (sin espacios, por ejemplo salon):
  sudo hostnamectl hostname salon
y vuelve a pegar el comando de instalar."
		fi
		origin=https://$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]').local
		tls=internal
		token=
		;;
	esac

	say
	media=
	music=
	profiles=
	if [ -n "$music_only" ]; then
		say "En una Raspberry, JellyCartoon es solo música, radio y podcasts: sin series ni películas."
		music=$(ask "Carpeta con la música (una carpeta por disco)" "$dir/musica")
		music=${music%/}
		# The music to the satellites and the house's speakers, by Snapcast.
		profiles=snapcast
	else
		media=$(ask "Carpeta donde copiarás los capítulos" "$dir/media")
		media=${media%/}
	fi

	# Retro games in /tv (#176), played in the browser of the device with the screen: the house only
	# serves the ROMs, so a Raspberry is enough.
	games=
	say
	if yes "¿Juegos retro en la Vista TV (NES, Super Nintendo, Game Boy, Mega Drive…)?" n; then
		games=$(ask "Carpeta con las ROMs (una carpeta por consola)" "$dir/roms")
		games=${games%/}
	fi

	say
	data=$(ask "Carpeta para los datos de JellyCartoon y su base de datos" "$dir/data")
	data=${data%/}

	say
	wud_password=
	if yes "¿Actualizar solo cada noche a la última versión?" s; then
		profiles=${profiles:+$profiles,}updates
		wud_password=$(openssl rand -hex 16)
	fi
	whisper=
	# Whisper runs on the GPU through /dev/dri (compose.prod.yaml); not on a Raspberry.
	if [ -z "$music_only" ] && [ -e /dev/dri ] &&
		yes "¿Órdenes de voz y subtítulos automáticos? (descarga un modelo de unos 500 MB)" n; then
		profiles=${profiles:+$profiles,}voz
		whisper=small
	fi

	[ -z "$media" ] || mkdir -p "$media"
	# Subidas: what is uploaded from Música (#776), the only part the app can write.
	[ -z "$music" ] || mkdir -p "$music/Subidas"
	# One folder per system, as games.ts names them: the others are not listed.
	if [ -n "$games" ]; then
		for system in nes snes gb gbc gba mastersystem megadrive arcade; do
			mkdir -p "$games/$system"
		done
	fi
	mkdir -p "$data"
	# Elsewhere than the default, the database too (in Docker's volume otherwise): on a Raspberry,
	# on its disk rather than the SD card, which Postgres wears out (#378).
	db_dir=
	[ "$data" = "$dir/data" ] || db_dir=$data/postgres
	umask 077
	{
		say "# Written by install.sh on $(date +%F). The rest of the variables: https://docs.seilide.app/tecnica/casa/produccion/"
		say "ORIGIN=\"$origin\""
		say "TLS=\"$tls\""
		[ -z "$token" ] || say "CF_API_TOKEN=\"$token\""
		say "BETTER_AUTH_SECRET=\"$(secret)\""
		[ -z "$media" ] || say "HOST_MEDIA_DIR=\"$media\""
		[ -z "$music" ] || say "HOST_MUSIC_DIR=\"$music\""
		[ -z "$games" ] || say "HOST_GAMES_DIR=\"$games\""
		[ -z "$tag" ] || say "IMAGE_TAG=\"$tag\""
		say "HOST_DATA_DIR=\"$data\""
		[ -z "$db_dir" ] || say "HOST_DB_DIR=\"$db_dir\""
		say "PUID=$(id -u)"
		say "PGID=$(id -g)"
		[ -z "$profiles" ] || say "COMPOSE_PROFILES=\"$profiles\""
		[ -z "$wud_password" ] || say "WUD_PASSWORD=\"$wud_password\""
		[ -z "$whisper" ] || say "WHISPER_MODEL=\"$whisper\""
	} >.env.part
	mv .env.part .env
	umask 022
	say "Escrito .env (solo lo lee $(id -un))."
fi

origin=$(env_value ORIGIN)
tls=$(env_value TLS)
host=${origin#https://}
host=${host%%/*}
[ -n "$host" ] || fail "En .env falta ORIGIN."

if [ "$tls" = internal ] && ! systemctl is-active --quiet avahi-daemon 2>/dev/null; then
	say
	say "Aviso: avahi no está en marcha, y sin él los demás aparatos no encuentran $host. Para arrancarlo:"
	say "  sudo systemctl enable --now avahi-daemon"
fi

# --- Start ---------------------------------------------------------------------------------------

say
say "Descargando JellyCartoon (la primera vez, unos minutos)…"
$compose pull --quiet
$compose up -d

# Caddy's certificate is for ORIGIN's name only: asked by that name (as a browser does), it
# answers once both the certificate and the app are ready.
say "Esperando a que conteste en $origin…"
tries=0
until curl -fsk -o /dev/null --resolve "$host:443:127.0.0.1" "https://$host/"; do
	tries=$((tries + 1))
	if [ "$tries" -ge 90 ]; then
		fail "No contesta en 3 minutos. Para ver qué pasa:
  cd $dir && $compose logs caddy app"
	fi
	sleep 2
done

say
say "✓ JellyCartoon está en marcha."

# Each update leaves the previous image without a tag (the same `stable`, moved), ~2 GB each, kept by
# Docker until pruned (#316): WUD does not remove them (no PRUNE in compose.prod.yaml). Every Sunday, those
# older than a week, in this user's crontab; added once.
prune='docker image prune -f --filter until=168h'
if command -v crontab >/dev/null 2>&1; then
	if ! crontab -l 2>/dev/null | grep -qF "$prune"; then
		{
			crontab -l 2>/dev/null
			say "0 5 * * 0 $prune >/dev/null 2>&1"
		} | crontab -
		say "Cada domingo a las 5:00 se borran las imágenes viejas de Docker (en el crontab de $(id -un))."
	fi
else
	say
	say "Aviso: este ordenador no tiene crontab. Cada actualización deja la imagen anterior (unos 2 GB);"
	say "bórralas de vez en cuando con: $prune"
fi

if [ "$tls" = internal ]; then
	$compose cp caddy:/data/caddy/pki/authorities/local/root.crt jellycartoon-raiz.crt >/dev/null 2>&1
	say
	say "Falta una cosa en cada aparato que vaya a usarla (móvil, tablet, ordenador), una sola vez:"
	say "instalar el certificado $dir/jellycartoon-raiz.crt. Pásalo por correo, una memoria o la red,"
	say "y sigue los pasos de su sistema en «A. Certificado propio de Caddy»:"
	say "  https://docs.seilide.app/tecnica/casa/solo-en-casa/#a-certificado-propio-de-caddy"
	say "Sin él, el navegador dice que la conexión no es segura: no aceptes el aviso, instala el certificado."
	say "Solo funciona con la wifi de casa. Y conviene una IP fija para este ordenador (en el router,"
	say "«reserva DHCP»)."
else
	ip=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p')
	say
	say "En Cloudflare, el registro A de $host tiene que llevar a ${ip:-la IP de este ordenador en casa},"
	say "en modo «DNS only» (sin proxy). Y conviene una IP fija para este ordenador (en el router, «reserva DHCP»)."
fi

say
say "Ábrela en el navegador: $origin"
say "La primera cuenta que se crea es la de quien administra: créala tú, ahora. Las demás personas"
say "de la casa se añaden después, en Ajustes → Casa → Personas de la casa."

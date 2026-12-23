#!/bin/sh
# ──────────────────────────────────────────────────────────────────────────
# restore-drill.sh  (DR — drill de restauro do Postgres com dados reais)
#
# Executa o drill de `docs/RESTORE.md` §4.1+§4.2+§6 numa base DESCARTÁVEL e
# registra automaticamente o resultado em `docs/restore-drills.log`.
#
# Porque existe: "backups não testados não são backups". O único passo que
# exige o operador é a chave privada `age` (offline por desenho). Tudo o resto
# é automatizado aqui para que o drill trimestral seja UM comando.
#
# Uso:
#   AGE_KEY_FILE=~/patacerta-backup-key.txt \
#     apps/api/scripts/restore-drill.sh [--dump ficheiro.age] [--minio tar.age]
#
#   # sem --dump: descarrega o dump mais recente do bucket offsite (precisa mc;
#   # com OFFSITE_ENDPOINT/ACCESS_KEY/SECRET_KEY definidos o alias `offsite` é
#   # passado por ambiente em `MC_HOST_offsite` — nunca em argv; sem essas
#   # variáveis usa o alias `offsite` já configurado, ver docs/RESTORE.md §4.1)
#   AGE_KEY_FILE=... OFFSITE_ENDPOINT=... OFFSITE_ACCESS_KEY=... OFFSITE_SECRET_KEY=... \
#     apps/api/scripts/restore-drill.sh
#
# Variáveis:
#   AGE_KEY_FILE   identidade age privada (obrigatória; NUNCA é impressa)
#   PGBIN          directoria dos binários do Postgres (default: PATH)
#   DRILL_PORT     porta TCP do cluster descartável (default: 55439)
#   DRILL_LOG      ficheiro de registo (default: docs/restore-drills.log)
#   OFFSITE_*      credenciais R2 (só se for preciso descarregar)
#
# Opções:
#   --dump <f>     dump .age já descarregado (salta o mc)
#   --minio <f>    tar .age dos uploads MinIO — valida a listagem do tar
#   --no-log       não escreve no registo (útil para ensaio)
#
# Exit: 0 drill OK · 1 erro de configuração · 2 dump inválido · 3 restauro falhou
#
# Requer: age, initdb, pg_ctl, createdb, psql, pg_restore (Postgres 16+).
# Não requer Docker nem root.
# ──────────────────────────────────────────────────────────────────────────
set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
DRILL_LOG="${DRILL_LOG:-$REPO/docs/restore-drills.log}"
DUMP=""
MINIO=""
WRITE_LOG=1

while [ $# -gt 0 ]; do
  case "$1" in
    --dump)   DUMP="${2:?--dump precisa de argumento}"; shift 2 ;;
    --minio)  MINIO="${2:?--minio precisa de argumento}"; shift 2 ;;
    --no-log) WRITE_LOG=0; shift ;;
    -h|--help) sed -n '2,40p' "$0"; exit 0 ;;
    *) echo "FATAL: opção desconhecida: $1" >&2; exit 1 ;;
  esac
done

log()  { printf '%s\n' "$*"; }
fail() { printf 'FATAL: %s\n' "$*" >&2; exit "${2:-1}"; }

# ── 0. dependências ───────────────────────────────────────────────────────
PGBIN="${PGBIN:-}"
pg() { if [ -n "$PGBIN" ]; then printf '%s/%s' "$PGBIN" "$1"; else printf '%s' "$1"; fi; }
for b in age; do
  command -v "$b" >/dev/null 2>&1 || fail "falta '$b' no PATH" 1
done
for b in initdb pg_ctl createdb psql pg_restore; do
  command -v "$(pg "$b")" >/dev/null 2>&1 || fail "falta '$b' no PATH (ou define PGBIN=/dir/dos/binarios)" 1
done
[ -n "${AGE_KEY_FILE:-}" ] || fail "define AGE_KEY_FILE=<chave privada age>" 1
[ -r "${AGE_KEY_FILE}" ]   || fail "AGE_KEY_FILE não é legível: $AGE_KEY_FILE" 1

# ── 1. obter o dump ───────────────────────────────────────────────────────
WORK="$(mktemp -d "${TMPDIR:-/tmp}/pata-drill.XXXXXX")" || fail "mktemp falhou"
DATADIR="$WORK/pgdata"; mkdir -p "$DATADIR"
cleanup() { "$(pg pg_ctl)" -D "$DATADIR" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT INT TERM

hc() {
  if [ -n "${HEALTHCHECKS_URL_DRILL:-}" ]; then
    wget -q -O /dev/null --timeout=10 "${HEALTHCHECKS_URL_DRILL}$1" 2>/dev/null || true
  fi
}

if [ -z "$DUMP" ]; then
  SRC="${OFFSITE_SRC:-offsite/patacerta-backups-offsite}"
  MC_HOST_EXPORTED=0
  if [ -n "${OFFSITE_ENDPOINT:-}" ] && [ -n "${OFFSITE_ACCESS_KEY:-}" ] && [ -n "${OFFSITE_SECRET_KEY:-}" ]; then
    command -v mc >/dev/null 2>&1 || fail "mc não instalado (necessário para descarregar do offsite)" 1
    # Credenciais só em ambiente (MC_HOST_<alias>): em argv ficariam visíveis
    # em `ps`/`/proc/<pid>/cmdline`; nunca imprimir nem pôr em ficheiros.
    _offsite_host="${OFFSITE_ENDPOINT#https://}"
    _offsite_host="${_offsite_host#http://}"
    _offsite_host="${_offsite_host%/}"
    case "$OFFSITE_ENDPOINT" in
      http://*) _offsite_scheme=http ;;
      *)        _offsite_scheme=https ;;
    esac
    MC_HOST_offsite="${_offsite_scheme}://${OFFSITE_ACCESS_KEY}:${OFFSITE_SECRET_KEY}@${_offsite_host}"
    export MC_HOST_offsite
    MC_HOST_EXPORTED=1
    unset _offsite_host _offsite_scheme
  fi
  command -v mc >/dev/null 2>&1 || fail "sem --dump e sem mc: indica --dump <ficheiro.age>" 1
  LATEST="$(mc ls --recursive "$SRC/postgres/" 2>/dev/null | awk '{print $NF}' | grep '\.dump\.age$' | sort | tail -1)"
  [ -n "$LATEST" ] || fail "nenhum dump encontrado em $SRC/postgres/ (ou mc não conseguiu listar — verifica OFFSITE_ENDPOINT/OFFSITE_ACCESS_KEY/OFFSITE_SECRET_KEY)" 1
  log "== dump remoto mais recente: $LATEST"
  mc cp "$SRC/$LATEST" "$WORK/drill.dump.age" >/dev/null || fail "mc cp falhou" 1
  [ "$MC_HOST_EXPORTED" = 0 ] || unset MC_HOST_offsite
  DUMP="$WORK/drill.dump.age"
  DUMP_ID="$LATEST"
else
  [ -r "$DUMP" ] || fail "--dump não é legível: $DUMP" 1
  DUMP_ID="$(basename "$DUMP")"
fi

# ── 2. guardas de integridade (OPS-08: dump vazio passava o guard de 100 B) ─
SIZE_AGE=$(wc -c < "$DUMP" | tr -d ' ')
log "== dump: $DUMP_ID (${SIZE_AGE} B encriptados)"
[ "$SIZE_AGE" -gt 1000 ] || fail "dump com ${SIZE_AGE} B — demasiado pequeno para ser um dump válido (ver docs/BACKUP.md §9)" 2
head -c 21 "$DUMP" | grep -q 'age-encryption.org/v1' || fail "o ficheiro não tem header age v1" 2

age -d -i "$AGE_KEY_FILE" -o "$WORK/drill.dump" "$DUMP" 2>"$WORK/age.err" \
  || { cat "$WORK/age.err" >&2; fail "age -d falhou (chave errada ou ficheiro corrompido)" 2; }
PLAIN=$(wc -c < "$WORK/drill.dump" | tr -d ' ')
log "== plaintext: ${PLAIN} B · header: $(head -c 5 "$WORK/drill.dump")"
head -c 5 "$WORK/drill.dump" | grep -q 'PGDMP' || fail "depois de desencriptar não é um dump custom do pg_dump" 2
TOC_LINES=$("$(pg pg_restore)" --list "$WORK/drill.dump" 2>/dev/null | grep -c '^[0-9]')
[ "$TOC_LINES" -gt 0 ] || fail "TOC vazio — dump sem objectos (não é um backup utilizável)" 2
log "== TOC: $TOC_LINES objectos"

# ── 3. cluster descartável (sem Docker, sem root) ─────────────────────────
PORT="${DRILL_PORT:-55439}"
log "== cluster descartável em $DATADIR (porta $PORT)"
"$(pg initdb)" -D "$DATADIR" -U drill --auth=trust >/dev/null 2>&1 || fail "initdb falhou" 3
"$(pg pg_ctl)" -D "$DATADIR" -o "-p $PORT -k $DATADIR -c listen_addresses=''" \
  -l "$WORK/pg.log" -w start >/dev/null 2>&1 || { tail -5 "$WORK/pg.log" >&2; fail "pg_ctl start falhou" 3; }
CONN="postgresql://drill@/drill_restore?host=$DATADIR&port=$PORT"
"$(pg createdb)" -h "$DATADIR" -p "$PORT" -U drill drill_restore || fail "createdb falhou" 3

# ── 4. restauro (mesmos argumentos de RESTORE.md §4.2) ────────────────────
T0=$(date +%s)
hc /start
"$(pg pg_restore)" --no-owner --no-privileges --clean --if-exists --jobs=4 \
  --dbname="$CONN" "$WORK/drill.dump" 2>"$WORK/pg_restore.err"
RC=$?
T1=$(date +%s); SECS=$((T1-T0))
# pg_restore devolve avisos como exit>0 quando --clean encontra objectos ausentes
if [ "$RC" -ne 0 ]; then
  log "== avisos do pg_restore (exit $RC):"; tail -5 "$WORK/pg_restore.err" | sed 's/^/   /'
fi

# ── 5. validação ──────────────────────────────────────────────────────────
Q() { "$(pg psql)" -h "$DATADIR" -p "$PORT" -U drill -d drill_restore -tAc "$1" 2>/dev/null | tr -d ' '; }
U=$(Q 'SELECT count(*) FROM "User"'); B=$(Q 'SELECT count(*) FROM "Breed"')
F=$(Q 'SELECT count(*) FROM "Feedback"')
S=$(Q 'SELECT count(*) FROM "SponsoredBreedSlot"')
FK=$(Q 'SELECT count(*) FROM "Breeder" b JOIN "User" u ON u.id=b."user_id"' 2>/dev/null || echo n/d)
log "== contagens: User=$U Breed=$B Feedback=$F SponsoredBreedSlot=$S FK(Breeder→User)=$FK"

RESULT=falha
if { [ "$RC" -eq 0 ] || [ "$RC" -eq 1 ]; } && [ -n "$U" ] && [ "$U" != "0" ] && [ -n "$B" ] && [ "$B" != "0" ]; then
  RESULT=ok
fi
MINIO_NOTE="n/d"
if [ -n "$MINIO" ]; then
  [ -r "$MINIO" ] || fail "--minio não é legível: $MINIO" 1
  age -d -i "$AGE_KEY_FILE" "$MINIO" > "$WORK/uploads.tar" 2>/dev/null || fail "age -d do tar MinIO falhou" 2
  NFILES=$(tar -tf "$WORK/uploads.tar" 2>/dev/null | wc -l | tr -d ' ')
  MINIO_NOTE="$NFILES"
  log "== minio: $NFILES entradas no tar"
fi

MINS=$(awk "BEGIN{printf \"%.1f\", $SECS/60}")
LINE="$(date -u +%F) | dump=$DUMP_ID | postgres=users:$U/breeds:$B/feedback:$F/slots:$S | minio=$MINIO_NOTE | tempo=${MINS}min | resultado=$RESULT | notas=restore-drill.sh"
log "== $LINE"
if [ "$WRITE_LOG" -eq 1 ]; then
  printf '%s\n' "$LINE" >> "$DRILL_LOG" && log "== registado em $DRILL_LOG"
else
  log "== --no-log: registo não escrito"
fi

if [ "$RESULT" = ok ]; then hc ""; else hc /fail; fi
log "DRILL=$RESULT"
[ "$RESULT" = ok ] || exit 3

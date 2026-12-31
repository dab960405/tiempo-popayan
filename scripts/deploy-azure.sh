#!/usr/bin/env bash
set -euo pipefail

digest="${1:?Indique el digest de la imagen}"
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]

target="ghcr.io/dab960405/tiempo-popayan@$digest"

deploy_dir="${DEPLOY_DIR:-/home/azureuser/deploy/tiempo-popayan-v0.4.0}"
project="${DEPLOY_PROJECT:-tiempo-popayan-prod}"
base="${DEPLOY_BASE_URL:-http://127.0.0.1:8787}"

cd "$deploy_dir"
test -f compose.yaml

exec 9>.deploy.lock
flock -n 9

compose=(docker compose -p "$project" -f compose.yaml)

verify_active() {
    local expected="$1"
    local current

    current=$("${compose[@]}" ps -q tiempo) || return 1
    test -n "$current" || return 1

    test "$(docker inspect -f '{{.Image}}' "$current")" = "$expected" ||
        return 1

    test "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Type}}:{{.Name}}{{end}}{{end}}' "$current")" = "volume:$project-data" ||
        return 1

    curl -fsS --max-time 10 "$base/healthz" |
        python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["ok"] is True and d["mode"] == "LIVE"' ||
        return 1

    curl -fsS --max-time 10 "$base/" -o /dev/null ||
        return 1

    curl -fsS --max-time 10 "$base/api/v1/overview" |
        python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["mode"] == "LIVE" and len(d["stations"]) > 0' ||
        return 1

    curl -fsS --max-time 10 "$base/api/v1/radar" -o /dev/null ||
        return 1
}

echo "=== VALIDACION PREVIA ==="

old_container=$("${compose[@]}" ps -q tiempo)
test -n "$old_container"

old_ref=$("${compose[@]}" config --images)
old_id=$(docker inspect -f '{{.Image}}' "$old_container")

test "$(docker image inspect -f '{{.Id}}' "$old_ref")" = "$old_id"
verify_active "$old_id"

if [ "$old_ref" = "$target" ]; then
    echo "La imagen solicitada ya esta desplegada."
    echo "DEPLOYMENT_OK"
    exit 0
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)-$$"
backup_dir="$deploy_dir/deploy-backups/$stamp"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"

cp -p compose.yaml "$backup_dir/compose.yaml"

echo "=== DESCARGANDO IMAGEN ==="
docker pull --platform linux/amd64 "$target"

new_id=$(docker image inspect -f '{{.Id}}' "$target")

test "$(docker image inspect -f '{{.Os}}/{{.Architecture}}' "$target")" = "linux/amd64"

echo "=== RESPALDO CONSISTENTE SQLITE ==="

docker exec "$old_container" /tiempo \
    --backup "/data/predeploy-$stamp.sqlite"

docker cp "$old_container:/data/predeploy-$stamp.sqlite" \
    "$backup_dir/tiempo.sqlite"

chmod 600 "$backup_dir/tiempo.sqlite"

python3 - "$backup_dir/tiempo.sqlite" <<'PY'
import sqlite3
import sys

with sqlite3.connect(sys.argv[1]) as db:
    assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert db.execute("PRAGMA foreign_key_check").fetchone() is None

print("PASS: respaldo SQLite consistente")
PY

switched=0
candidate=$(mktemp "$deploy_dir/.compose-cd-XXXXXX.yaml")

cleanup() {
    status=$?
    trap - EXIT

    if [ "$status" -ne 0 ] && [ "$switched" -eq 1 ]; then
        echo "=== DESPLIEGUE FALLIDO: INICIANDO ROLLBACK ==="

        if cp -p "$backup_dir/compose.yaml" compose.yaml &&
           "${compose[@]}" up -d --no-build --pull never \
               --force-recreate --wait --wait-timeout 120 tiempo &&
           verify_active "$old_id"; then

            echo "ROLLBACK_OK"
        else
            echo "ROLLBACK_FAILED"
        fi
    fi

    rm -f "$candidate"
    exit "$status"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "=== PREPARANDO CONFIGURACION ==="

test "$(grep -cE '^[[:space:]]+image:' compose.yaml)" -eq 1

sed -E "s|^([[:space:]]+image:[[:space:]]*).*$|\1$target|" \
    compose.yaml > "$candidate"

chmod --reference=compose.yaml "$candidate"

if [ "$EUID" -eq 0 ]; then
    chown --reference=compose.yaml "$candidate"
fi

docker compose -p "$project" -f "$candidate" config --quiet

test "$(docker compose -p "$project" -f "$candidate" config --images)" = "$target"

echo "=== DESPLEGANDO VERSION ==="

switched=1
mv "$candidate" compose.yaml

"${compose[@]}" up -d --no-build --pull never \
    --force-recreate --wait --wait-timeout 120 tiempo

echo "=== VALIDACION POSTERIOR ==="

verify_active "$new_id"

echo "Respaldo: $backup_dir"
echo "Imagen: $target"
echo "DEPLOYMENT_OK"

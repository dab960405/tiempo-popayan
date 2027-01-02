#!/usr/bin/env bash
set -euo pipefail

image="${1:?Indique la imagen Docker}"
container="tiempo-popayan-ci-$(date +%s)-$$"

cleanup() {
    status=$?
    if [ "$status" -ne 0 ]; then
        docker logs --tail 80 "$container" 2>/dev/null || true
    fi
    docker rm -f "$container" >/dev/null 2>&1 || true
    exit "$status"
}

trap cleanup EXIT

echo "=== ARRANQUE REPLAY ==="
docker run -d --init \
    --name "$container" \
    -p 127.0.0.1::8787 \
    "$image" --replay

base="http://$(docker port "$container" 8787/tcp)"
echo "URL de prueba: $base"

echo "=== ESPERANDO SALUD ==="
ready=false
for attempt in $(seq 1 60); do
    if health=$(curl -fsS --max-time 3 "$base/healthz" 2>/dev/null); then
        ready=true
        break
    fi
    sleep 1
done

if [ "$ready" != true ]; then
    echo "ERROR: El contenedor no respondio."
    exit 1
fi

echo "$health" | python3 -c '
import json, sys
d = json.load(sys.stdin)
assert d["ok"] is True
assert d["mode"] == "REPLAY"
print("PASS: salud y modo REPLAY")
'

docker exec "$container" /tiempo --health

echo "=== FRONTEND ==="
frontend=$(curl -fsS --max-time 15 "$base/")
grep -qi "MeteoPubenza" <<< "$frontend"
echo "PASS: frontend disponible"

echo "=== API OVERVIEW ==="
curl -fsS --max-time 15 "$base/api/v1/overview" | python3 -c '
import json, sys
d = json.load(sys.stdin)
assert d["mode"] == "REPLAY"
assert len(d["stations"]) > 0
assert len(d["forecast"]["hours"]) > 0
print("PASS: estaciones y pronostico disponibles")
'

echo "=== API RADAR ==="
curl -fsS --max-time 15 "$base/api/v1/radar" | python3 -c '
import json, sys
d = json.load(sys.stdin)
assert d["mode"] == "REPLAY"
print("PASS: API radar disponible")
'

echo "=== SMOKE TEST COMPLETADO ==="

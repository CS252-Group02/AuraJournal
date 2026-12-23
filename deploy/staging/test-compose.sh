#!/usr/bin/env bash
# Run on a disposable Linux CI runner with Docker Compose 2.24.4 or newer.
set -euo pipefail
export STAGING_CONFIG_DIR
STAGING_CONFIG_DIR=$(mktemp -d)
export RELEASE_SHA STAGING_HOST=localhost VITE_RECORD_LIVE_TRANSCRIPTION_ENABLED=false
RELEASE_SHA=$(git rev-parse HEAD)
compose() {
  docker compose -p "aurajournal-staging-ci-$$" -f deploy/staging/compose.yaml \
    -f deploy/staging/compose.ci.yaml "$@"
}

# Keep the canonical URL, certificate name and redirect checks intact. Re-read
# port assignments after recreating web, including for the child check script.
configure_test_ports() {
  local http_address
  http_address=$(compose port web 80)
  https_address=$(compose port web 443)
  [[ $http_address =~ ^127\.0\.0\.1:[0-9]+$ && $https_address =~ ^127\.0\.0\.1:[0-9]+$ ]]
  export CURL_HOME="$STAGING_CONFIG_DIR"
  printf 'connect-to = "localhost:80:%s"\nconnect-to = "localhost:443:%s"\n' \
    "$http_address" "$https_address" > "$CURL_HOME/.curlrc"
}
cleanup() {
  local status=$?
  if (( status != 0 )); then
    compose logs --no-color --tail=80 db api web || true
  fi
  compose down --volumes || true
  rm -rf -- "$STAGING_CONFIG_DIR"
  return "$status"
}
trap cleanup EXIT

mkdir "$STAGING_CONFIG_DIR/tls"
cd "$STAGING_CONFIG_DIR/tls"
openssl req -x509 -newkey rsa:2048 -noenc -days 1 -subj /CN=AuraJournal-CI-CA -keyout ca.key -out ca.crt
openssl req -new -newkey rsa:2048 -noenc -subj /CN=db -keyout db.key -out db.csr
printf 'subjectAltName=DNS:db\nextendedKeyUsage=serverAuth\n' > db.ext
openssl x509 -req -days 1 -in db.csr -CA ca.crt -CAkey ca.key -CAcreateserial -extfile db.ext -out db.crt
chmod 644 ca.crt db.crt
db_uid=$(docker run --rm --entrypoint id postgres:17-bookworm -u postgres)
sudo chown "$db_uid" db.key
sudo chmod 600 db.key
cd - >/dev/null

printf '%s\n' 'ci-only-bootstrap-password' > "$STAGING_CONFIG_DIR/postgres-admin"
printf '%s\n' 'DATABASE_URL=postgresql+psycopg://aurajournal_runtime:ci-only-runtime-password@db:5432/aurajournal?sslmode=verify-full&sslrootcert=/db-ca/ca.crt' > "$STAGING_CONFIG_DIR/api.env"
printf '%s\n' 'REFLECTION_CHAT_ENABLED=false' 'GROQ_API_KEY=' 'DEEPGRAM_API_KEY=' >> "$STAGING_CONFIG_DIR/api.env"
printf '%s\n' 'MIGRATION_DATABASE_URL=postgresql+psycopg://aurajournal_owner:ci-only-owner-password@db:5432/aurajournal?sslmode=verify-full&sslrootcert=/db-ca/ca.crt' > "$STAGING_CONFIG_DIR/migrate.env"
chmod 600 "$STAGING_CONFIG_DIR/"{postgres-admin,api.env,migrate.env}

compose --profile ops config --quiet
compose build api web
compose run --rm --no-deps web caddy validate --config /etc/caddy/Caddyfile
compose up -d --wait db
compose exec -T -u postgres db psql -X -v ON_ERROR_STOP=1 -d aurajournal <<'SQL'
ALTER ROLE aurajournal_owner PASSWORD 'ci-only-owner-password';
ALTER ROLE aurajournal_runtime PASSWORD 'ci-only-runtime-password';
SQL
compose run --rm migrate python -m alembic upgrade 0012
compose exec -T -u postgres db psql -X -v ON_ERROR_STOP=1 -d aurajournal <<'SQL'
INSERT INTO journal_entries (id, user_id, content, journal_date)
SELECT '00000000-0000-4000-8000-000000000012', id, 'Fictional journal from before the upgrade.', '2024-02-29'
FROM users WHERE email = 'development@aurajournal.local';
SQL
compose exec -T -u postgres db pg_dump -Fc -d aurajournal > "$STAGING_CONFIG_DIR/before-upgrade.dump"
compose exec -T -u postgres db createdb -O aurajournal_owner aurajournal_restore_check
compose exec -T -u postgres db pg_restore --single-transaction --exit-on-error \
  -d aurajournal_restore_check < "$STAGING_CONFIG_DIR/before-upgrade.dump"
db_value() {
  compose exec -T -u postgres db psql -X -At -v ON_ERROR_STOP=1 -d "$1" -c "$2"
}
[[ $(db_value aurajournal_restore_check 'SELECT version_num FROM alembic_version') == 0012 ]]
legacy_content="SELECT content FROM journal_entries WHERE id='00000000-0000-4000-8000-000000000012'"
[[ $(db_value aurajournal_restore_check "$legacy_content") == 'Fictional journal from before the upgrade.' ]]
compose run --rm migrate
[[ $(db_value aurajournal 'SELECT version_num FROM alembic_version') == 0021 ]]
[[ $(db_value aurajournal "$legacy_content") == 'Fictional journal from before the upgrade.' ]]
compose exec -T -u postgres db psql -X -d aurajournal -f - < scripts/database-runtime-role.sql
compose up -d --no-build --wait api web
# Compose reports Caddy running before it has finished creating the local CA.
for attempt in {1..15}; do
  if compose exec -T web test -s /data/caddy/pki/authorities/local/root.crt; then
    break
  fi
  sleep 1
done
compose cp web:/data/caddy/pki/authorities/local/root.crt "$STAGING_CONFIG_DIR/caddy-ca.crt"
configure_test_ports
curl --fail --silent --show-error --retry 8 --retry-all-errors --retry-max-time 15 \
  --max-time 3 --cacert "$STAGING_CONFIG_DIR/caddy-ca.crt" https://localhost/ >/dev/null
CURL_CA_BUNDLE="$STAGING_CONFIG_DIR/caddy-ca.crt" bash deploy/staging/check-https.sh https://localhost

request() {
  curl --fail --silent --show-error --max-time 15 --cacert "$STAGING_CONFIG_DIR/caddy-ca.crt" \
    -H 'Origin: https://localhost' -H 'Content-Type: application/json' -H 'X-AuraJournal-CSRF: 1' "$@"
}
cookies="$STAGING_CONFIG_DIR/session.cookies"
account='{"email":"staging-ci@example.com","password":"fictional-container-test-password"}'
request -c "$cookies" -d "$account" https://localhost/api/auth/register >/dev/null
request -b "$cookies" -c "$cookies" -d '{}' https://localhost/api/auth/logout
request -c "$cookies" -d "$account" https://localhost/api/auth/login >/dev/null
entry=$(request -b "$cookies" -d '{"content":"Container persistence check."}' https://localhost/api/entries)
entry_id=$(python3 -c 'import json, sys; print(json.load(sys.stdin)["id"])' <<< "$entry")
photo_url="https://localhost/api/entries/$entry_id/photos/00000000-0000-4000-8000-000000000021"
compose exec -T api python -c 'import sys; from PIL import Image; Image.new("RGB", (32, 24)).save(sys.stdout.buffer, "PNG")' > "$STAGING_CONFIG_DIR/photo.png"
curl --fail --silent --show-error --max-time 15 --cacert "$STAGING_CONFIG_DIR/caddy-ca.crt" \
  -b "$cookies" -H 'Origin: https://localhost' -H 'X-AuraJournal-CSRF: 1' -H 'Content-Type: image/png' \
  --data-binary "@$STAGING_CONFIG_DIR/photo.png" "$photo_url" >/dev/null
[[ $(request -b "$cookies" "https://localhost/api/entries/$entry_id/pixel-art/status" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["generation"]["status"])') == not_requested ]]
entry=$(request -b "$cookies" "https://localhost/api/entries/$entry_id")
request -b "$cookies" -d '{"title":"Test memoir"}' https://localhost/api/memoir/2026/title >/dev/null
request -b "$cookies" https://localhost/api/memoir/2026 | python3 -c 'import json, sys; assert json.load(sys.stdin)["savedTitle"] == "Test memoir"'
compose restart api
compose up -d --no-build --wait api web
saved=$(request -b "$cookies" "https://localhost/api/entries/$entry_id")
[[ $entry == "$saved" ]]
request -b "$cookies" "$photo_url/content" > "$STAGING_CONFIG_DIR/saved-photo.jpg"
[[ -s "$STAGING_CONFIG_DIR/saved-photo.jpg" ]]
printf '%s\n' 'HTTPS login and journal persistence after API restart passed.'

# The disabled provider rejects the request before decoding WebM or making any paid call.
printf '\x1a\x45\xdf\xa3' > "$STAGING_CONFIG_DIR/disabled-speech.webm"
python scripts/smoke-api.py --api-url "https://localhost:${https_address##*:}" --origin https://localhost \
  --scenario providers-disabled --audio "$STAGING_CONFIG_DIR/disabled-speech.webm" \
  --ca-file "$STAGING_CONFIG_DIR/caddy-ca.crt"

# Reapply the release to the same volumes and confirm its data and HTTPS routing.
compose run --rm migrate
compose up -d --force-recreate --no-build --wait api web
configure_test_ports
curl --fail --silent --show-error --retry 8 --retry-all-errors --retry-max-time 15 \
  --max-time 3 --cacert "$STAGING_CONFIG_DIR/caddy-ca.crt" https://localhost/ >/dev/null
CURL_CA_BUNDLE="$STAGING_CONFIG_DIR/caddy-ca.crt" bash deploy/staging/check-https.sh https://localhost
[[ $(db_value aurajournal 'SELECT version_num FROM alembic_version') == 0021 ]]
[[ $(request -b "$cookies" "https://localhost/api/entries/$entry_id") == "$entry" ]]
request -b "$cookies" "$photo_url/content" | cmp "$STAGING_CONFIG_DIR/saved-photo.jpg" -
printf '%s\n' 'Verified pre-upgrade backup restore, upgrade to 0021, and clean service redeploy.'

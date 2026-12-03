#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  16) image='postgres:16@sha256:ca0bd484cb98bf4b24eb1010e73fb3fcbd6714d240fbc1a10eea5b7dbecb641d' ;;
  17) image='postgres:17@sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3' ;;
  *) echo 'Provide PostgreSQL major 16 or 17.' >&2; exit 64 ;;
esac

candidate="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
canonical="$(cd "$candidate/../.." && pwd)"
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
docker_args=(
  --network none --label phoenix.identity-journey=synthetic
  -e POSTGRES_USER=phoenix_bootstrap -e POSTGRES_DB=phoenix_canonical_dev -e POSTGRES_PASSWORD
)
container=$(docker run -d "${docker_args[@]}" "$image")
unset POSTGRES_PASSWORD
trap 'docker rm -fv "$container" >/dev/null' EXIT

for attempt in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U phoenix_bootstrap -d phoenix_canonical_dev >/dev/null; then break; fi
  if [[ "$attempt" == 60 ]]; then echo 'Synthetic database startup timed out.' >&2; exit 1; fi
  sleep 1
done

docker cp "$canonical/migrations" "$container:/opt/canonical-migrations"
docker cp "$canonical/verification/migrate.sh" "$container:/opt/migrate.sh"
docker exec -e CANONICAL_EXPECTED_MIGRATIONS=37 "$container" bash /opt/migrate.sh

psql_synthetic() {
  local args=(-X -h 127.0.0.1 -U phoenix_bootstrap -v ON_ERROR_STOP=1)
  docker exec -i -e PGPASSFILE=/tmp/canonical-premerge.pgpass "$container" psql "${args[@]}" "$@"
}

for protected_candidate in storage.sql crm-intake.sql crm-chain.sql crm-access.sql crm-conversion-access.sql crm-renewal-follow-up.sql service-renewal.sql renewal-access.sql official-travel.sql document-dates.sql review-plans.sql episode-transition.sql sponsorship.sql adult-delegation.sql station-authorization.sql founder-summary.sql; do
  if output=$(psql_synthetic -d phoenix_canonical_dev < "$candidate/$protected_candidate" 2>&1); then
    echo "The unapproved database-name guard did not block $protected_candidate." >&2
    exit 1
  fi
  [[ "$output" == *IDENTITY_JOURNEY_SYNTHETIC_DATABASE_REQUIRED* ]]
done
psql_synthetic -d postgres -c 'ALTER DATABASE phoenix_canonical_dev RENAME TO phoenix_identity_journey_synthetic_ci'
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/storage.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/renewal.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/../service-workbench/0038_service_project_workbench.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/station-authorization.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/crm-intake.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/crm-chain.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/crm-access.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/crm-conversion-access.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/service-renewal.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/renewal-access.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/crm-renewal-follow-up.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/residence.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/episode-transition.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/sponsorship.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/timeline.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/document-dates.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/adult-delegation.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/member-profile.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/review-plans.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/member-residence.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/official-travel.sql"
psql_synthetic -q -d phoenix_identity_journey_synthetic_ci < "$candidate/founder-summary.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/verify.sql"
psql_synthetic -d phoenix_identity_journey_synthetic_ci < "$candidate/verify-episode-transition.sql"

db=phoenix_identity_journey_synthetic_ci
psql_synthetic -d "$db" < "$candidate/verify-worker-fixture.sql"
claim="SELECT claim_token FROM identity.claim_journey_station_reminders(1);"
publish_sql() {
  [[ "$1" =~ ^[0-9a-f-]{36}$ ]] || return 64
  printf "SELECT identity.publish_journey_station_notice('01910000-0000-7000-8100-000000000008', '01910000-0000-7000-8100-000000000003', '01910000-0000-7000-8100-000000000007', '%s');" "$1"
}
retry_sql() {
  [[ "$1" =~ ^[0-9a-f-]{36}$ ]] || return 64
  printf "SELECT identity.retry_journey_station_reminder('01910000-0000-7000-8100-000000000008', '01910000-0000-7000-8100-000000000007', '%s');" "$1"
}
stale_token=$(psql_synthetic -qAt -d "$db" -c "$claim")
[[ -z "$(psql_synthetic -qAt -d "$db" -c "$claim")" ]]
psql_synthetic -qAt -d "$db" -c "UPDATE identity.journey_station_reminders
  SET claim_until = clock_timestamp() - interval '1 second'
  WHERE reminder_id = '01910000-0000-7000-8100-000000000008'"
active_token=$(psql_synthetic -qAt -d "$db" -c "$claim")
[[ "$stale_token" != "$active_token" ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "$(publish_sql "$stale_token")")" == 'CLAIM_LOST' ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "$(retry_sql "$stale_token")")" == 'f' ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "$(retry_sql "$active_token")")" == 't' ]]
[[ -z "$(psql_synthetic -qAt -d "$db" -c "$claim")" ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "
  SELECT count(*) FROM identity.journey_station_reminders
  WHERE reminder_id = '01910000-0000-7000-8100-000000000008'
    AND state = 'RETRY' AND attempt_count = 3 AND claim_token IS NULL
    AND retry_not_before > clock_timestamp() + interval '19 minutes'
    AND retry_not_before <= clock_timestamp() + interval '20 minutes'")" == '1' ]]
psql_synthetic -qAt -d "$db" -c "UPDATE identity.journey_station_reminders
  SET retry_not_before = clock_timestamp() - interval '1 second'
  WHERE reminder_id = '01910000-0000-7000-8100-000000000008'"
active_token=$(psql_synthetic -qAt -d "$db" -c "$claim")
publication=$(publish_sql "$active_token")
membership="UPDATE core.family_memberships SET valid_until = %s WHERE membership_id = '01910000-0000-7000-8100-000000000004';"

# Worker A publishes without committing. Waiting for its explicit result keeps
# the competing transaction deterministic without a fixed pg_sleep window.
coproc PUBLISHER { psql_synthetic -qAt -d "$db"; }
publisher_pid=$PUBLISHER_PID
printf 'BEGIN;\n%s\n' "$publication" >&"${PUBLISHER[1]}"
IFS= read -r -t 20 staged <&"${PUBLISHER[0]}"
[[ "$staged" == 'DELIVERED' ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "SET statement_timeout='4s'; $publication")" == 'UNAVAILABLE' ]]
printf 'ROLLBACK;\n\\q\n' >&"${PUBLISHER[1]}"
wait "$publisher_pid"

# A recipient that lost membership during recovery must not receive the
# retried notice. Restoring the synthetic membership exercises a valid retry.
psql_synthetic -qAt -d "$db" -c "$(printf "$membership" 'clock_timestamp()')"
[[ "$(psql_synthetic -qAt -d "$db" -c "$publication")" == 'RECIPIENT_UNAVAILABLE' ]]
psql_synthetic -qAt -d "$db" -c "$(printf "$membership" NULL)"
[[ "$(psql_synthetic -qAt -d "$db" -c "$publication")" == 'DELIVERED' ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "$publication")" == 'ALREADY_DELIVERED' ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "
  SELECT count(*) FROM identity.journey_station_notices n
  JOIN identity.journey_station_reminders r USING (reminder_id)
  WHERE n.reminder_id = '01910000-0000-7000-8100-000000000008'
    AND n.published_at = r.delivered_at AND r.state = 'DELIVERED'
    AND r.attempt_count = 3 AND r.retry_not_before IS NULL AND r.claim_token IS NULL")" == '1' ]]
echo "PASS competing sessions, expired claim recovery, stale Worker fencing, durable retry, membership revocation and single receipt: PG$1"

# The CRM handoff must exercise Canonical with a real FAMILY app LOGIN, separate
# from the issuer and fixture owners. Only the disposable container sees secrets.
for role in app binder workbench intake reporting conversion renewal evidence; do
  synthetic_login="identity_journey_fixture_$role"
  synthetic_password="$(openssl rand -hex 32)"
  printf '127.0.0.1:5432:*:%s:%s\n' "$synthetic_login" "$synthetic_password" |
    docker exec -i "$container" sh -c "umask 077; cat > /tmp/identity-crm-$role.pgpass"
  psql_synthetic -q -d "$db" -v fixture_login="$synthetic_login" -v fixture_password="$synthetic_password" <<'SQL'
CREATE ROLE :"fixture_login" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT PASSWORD :'fixture_password';
GRANT CONNECT ON DATABASE phoenix_identity_journey_synthetic_ci TO :"fixture_login";
SQL
done
unset synthetic_password
psql_synthetic -q -d "$db" <<'SQL'
GRANT phoenix_canonical_app TO identity_journey_fixture_app WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_canonical_app TO identity_journey_fixture_intake WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_identity_journey_crm_intake TO identity_journey_fixture_intake WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_identity_journey_crm_read TO identity_journey_fixture_reporting WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_identity_journey_crm_conversion TO identity_journey_fixture_conversion WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_identity_journey_renewal TO identity_journey_fixture_renewal WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_identity_journey_evidence TO identity_journey_fixture_evidence WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_canonical_context_binder TO identity_journey_fixture_binder WITH INHERIT TRUE, SET FALSE;
GRANT phoenix_canonical_service_workbench TO identity_journey_fixture_workbench WITH INHERIT TRUE, SET FALSE;
SQL
psql_synthetic -q -d "$db" < "$candidate/verify-crm-fixture.sql"
psql_synthetic -q -d "$db" < "$candidate/verify-station-authorization.sql"

# Hold an in-flight authorized publication in one DB session. The family
# withdrawal must wait for that grant lock, then deny later Worker calls.
station_case='01910000-0000-7000-8100-000000000005'
station_recipient='01910000-0000-7000-8100-000000000003'
station_grant='01910000-0000-7000-8100-000000000070'
station_context="
  SELECT auth.issue_context_ticket('$station_recipient','01910000-0000-7000-8100-000000000002',
    '01910000-0000-7000-8100-000000000001','FAMILY',clock_timestamp()+interval '45 seconds',
    gen_random_uuid(),'$station_recipient') AS ticket \\gset
  SELECT auth.redeem_context_ticket(:'ticket'::uuid,'$station_recipient') \\gset
"
issue_station="SELECT identity.issue_journey_station_authorization('$station_grant','$station_case',
  clock_timestamp()+interval '1 hour','2026-11-28.v1',true);"
withdraw_station="SELECT identity.revoke_journey_station_authorization('$station_grant');"
[[ "$(psql_synthetic -qAt -d "$db" <<< "$station_context $issue_station")" == "$station_grant" ]]
authorized_publication="${publication/identity.publish_journey_station_notice/identity.publish_authorized_journey_station_notice}"
coproc STATION_PUBLISHER { psql_synthetic -qAt -d "$db"; }
station_publisher_pid=$STATION_PUBLISHER_PID
printf 'BEGIN;\n%s\n' "$authorized_publication" >&"${STATION_PUBLISHER[1]}"
IFS= read -r -t 20 station_status <&"${STATION_PUBLISHER[0]}"
[[ "$station_status" == 'ALREADY_DELIVERED' ]]
if output=$(psql_synthetic -qAt -d "$db" <<< "SET lock_timeout='500ms'; $station_context $withdraw_station" 2>&1); then
  echo 'Station withdrawal did not serialize with publication.' >&2
  exit 1
fi
[[ "$output" == *'canceling statement due to lock timeout'* ]]
printf 'COMMIT;\n\\q\n' >&"${STATION_PUBLISHER[1]}"
wait "$station_publisher_pid"
[[ "$(psql_synthetic -qAt -d "$db" <<< "$station_context $withdraw_station")" == 't' ]]
[[ "$(psql_synthetic -qAt -d "$db" -c "$authorized_publication")" == 'AUTHORIZATION_DENIED' ]]
echo "PASS station publication and withdrawal serialize across independent PostgreSQL $1 sessions"
node --experimental-strip-types --import "$candidate/register-native-typescript.mjs" "$candidate/verify-worker.mjs" "$container"
echo "PASS Identity Journey candidate PostgreSQL $1; synthetic fixture only"

#!/usr/bin/env bash
set -euo pipefail

if [[ -f .env.local ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env.local
  set +a
fi

: "${DATABASE_URL:?DATABASE_URL must be configured}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be configured so customer data is never stored unencrypted}"

command -v pg_dump >/dev/null || { echo "pg_dump is required (install PostgreSQL client tools)." >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required to encrypt backups." >&2; exit 1; }

backup_dir="${BACKUP_DIR:-./backups}"
retention_days="${BACKUP_RETENTION_DAYS:-30}"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
base_name="whatsapp-assistant-${timestamp}.dump"
plain_path="${backup_dir}/.${base_name}.tmp"
encrypted_path="${backup_dir}/${base_name}.enc"

if [[ -z "${backup_dir}" || "${backup_dir}" == "/" ]]; then
  echo "BACKUP_DIR must be a specific directory, not the filesystem root." >&2
  exit 1
fi
if ! [[ "${retention_days}" =~ ^[0-9]+$ ]]; then
  echo "BACKUP_RETENTION_DAYS must be a non-negative integer." >&2
  exit 1
fi

mkdir -p "${backup_dir}"
chmod 700 "${backup_dir}"
trap 'rm -f "${plain_path}"' EXIT

pg_dump --format=custom --no-owner --no-privileges --file="${plain_path}" "${DATABASE_URL}"
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 \
  -in "${plain_path}" -out "${encrypted_path}" \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE
chmod 600 "${encrypted_path}"
(cd "${backup_dir}" && shasum -a 256 "$(basename "${encrypted_path}")") > "${encrypted_path}.sha256"
chmod 600 "${encrypted_path}.sha256"

if [[ -n "${BACKUP_S3_URI:-}" ]]; then
  command -v aws >/dev/null || { echo "aws CLI is required when BACKUP_S3_URI is configured." >&2; exit 1; }
  aws s3 cp "${encrypted_path}" "${BACKUP_S3_URI%/}/$(basename "${encrypted_path}")"
  aws s3 cp "${encrypted_path}.sha256" "${BACKUP_S3_URI%/}/$(basename "${encrypted_path}.sha256")"
fi

find "${backup_dir}" -type f -name 'whatsapp-assistant-*.dump.enc*' -mtime "+${retention_days}" -delete
echo "Encrypted backup created: ${encrypted_path}"

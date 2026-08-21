#!/usr/bin/env bash
set -euo pipefail

if [[ -f .env.local ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env.local
  set +a
fi

backup_path="${1:-}"
: "${backup_path:?Usage: npm run backup:verify -- /path/to/backup.dump.enc}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be configured}"

command -v pg_restore >/dev/null || { echo "pg_restore is required (install PostgreSQL client tools)." >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required to decrypt backups." >&2; exit 1; }
[[ -f "${backup_path}" ]] || { echo "Backup not found: ${backup_path}" >&2; exit 1; }
[[ -f "${backup_path}.sha256" ]] || { echo "Checksum not found: ${backup_path}.sha256" >&2; exit 1; }

backup_dir="$(cd "$(dirname "${backup_path}")" && pwd)"
backup_name="$(basename "${backup_path}")"
(cd "${backup_dir}" && shasum -a 256 -c "${backup_name}.sha256")
temporary_dump="$(mktemp "${TMPDIR:-/tmp}/whatsapp-assistant-restore.XXXXXX")"
trap 'rm -f "${temporary_dump}"' EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in "${backup_path}" -out "${temporary_dump}" \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE
pg_restore --list "${temporary_dump}" >/dev/null
echo "Backup checksum, decryption, and PostgreSQL archive structure are valid."

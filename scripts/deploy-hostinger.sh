#!/usr/bin/env bash
set -Eeuo pipefail

readonly DIST_DIR="dist"
readonly EXPECTED_DOCUMENT_ROOT="domains/tradign.com/public_html"
readonly PUBLIC_FILES=(
  ".htaccess"
  "404.html"
  "robots.txt"
  "sitemap.xml"
  "index.html"
)
readonly PUBLIC_DIRS=(
  "_tools"
  "calculator"
)
readonly PUBLISHED_FILES=(
  ".htaccess"
  "404.html"
  "robots.txt"
  "sitemap.xml"
  "index.html"
  "calculator/index.html"
  "_tools/assets/favicon.svg"
  "_tools/js/calculator.js"
  "_tools/js/site.js"
  "_tools/js/tools.js"
  "_tools/styles/tokens.css"
  "_tools/styles/reset.css"
  "_tools/styles/primitives.css"
  "_tools/styles/components.css"
)
readonly ALLOWED_REMOTE_PATHS=(
  ".htaccess"
  "404.html"
  "robots.txt"
  "sitemap.xml"
  "index.html"
  "calculator"
  "calculator/index.html"
  "_tools"
  "_tools/assets"
  "_tools/assets/favicon.svg"
  "_tools/js"
  "_tools/js/calculator.js"
  "_tools/js/site.js"
  "_tools/js/tools.js"
  "_tools/styles"
  "_tools/styles/tokens.css"
  "_tools/styles/reset.css"
  "_tools/styles/primitives.css"
  "_tools/styles/components.css"
)

require_variable() {
  local variable_name="$1"
  if [[ -z "${!variable_name:-}" ]]; then
    printf 'Missing required variable: %s\n' "$variable_name" >&2
    exit 1
  fi
}

for variable_name in \
  HOSTINGER_SSH_HOST \
  HOSTINGER_SSH_USER \
  HOSTINGER_SSH_PORT \
  HOSTINGER_DOCUMENT_ROOT \
  HOSTINGER_SSH_KEY_FILE \
  HOSTINGER_SSH_KNOWN_HOSTS_FILE
do
  require_variable "$variable_name"
done

[[ "$HOSTINGER_SSH_HOST" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || {
  printf 'HOSTINGER_SSH_HOST has an invalid value.\n' >&2
  exit 1
}
[[ "$HOSTINGER_SSH_USER" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || {
  printf 'HOSTINGER_SSH_USER has an invalid value.\n' >&2
  exit 1
}
[[ "$HOSTINGER_SSH_PORT" =~ ^[0-9]+$ ]] || {
  printf 'HOSTINGER_SSH_PORT must be numeric.\n' >&2
  exit 1
}
(( 10#$HOSTINGER_SSH_PORT >= 1 && 10#$HOSTINGER_SSH_PORT <= 65535 )) || {
  printf 'HOSTINGER_SSH_PORT is outside the valid TCP port range.\n' >&2
  exit 1
}
[[ "$HOSTINGER_DOCUMENT_ROOT" == "$EXPECTED_DOCUMENT_ROOT" ]] || {
  printf 'HOSTINGER_DOCUMENT_ROOT must target the dedicated Tradign web root.\n' >&2
  exit 1
}

for credential_file in \
  "$HOSTINGER_SSH_KEY_FILE" \
  "$HOSTINGER_SSH_KNOWN_HOSTS_FILE"
do
  [[ -f "$credential_file" && ! -L "$credential_file" && -s "$credential_file" ]] || {
    printf 'A required SSH credential file is missing or unsafe.\n' >&2
    exit 1
  }
  [[ "$credential_file" =~ ^[A-Za-z0-9_./-]+$ ]] || {
    printf 'SSH credential file paths contain unsafe characters.\n' >&2
    exit 1
  }
done

expected_files="$(printf '%s\n' "${PUBLISHED_FILES[@]}" | LC_ALL=C sort)"
actual_files="$(
  find "$DIST_DIR" -type f -print \
    | sed "s#^${DIST_DIR}/##" \
    | LC_ALL=C sort
)"
[[ "$actual_files" == "$expected_files" ]] || {
  printf 'dist does not match the reviewed Hostinger allowlist.\n' >&2
  exit 1
}

if find "$DIST_DIR" -type l -print -quit | grep -q .; then
  printf 'The Hostinger payload must not contain symbolic links.\n' >&2
  exit 1
fi

readonly REMOTE="${HOSTINGER_SSH_USER}@${HOSTINGER_SSH_HOST}"
readonly SSH_OPTIONS=(
  -p "$HOSTINGER_SSH_PORT"
  -i "$HOSTINGER_SSH_KEY_FILE"
  -o BatchMode=yes
  -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=yes
  -o "UserKnownHostsFile=${HOSTINGER_SSH_KNOWN_HOSTS_FILE}"
)
readonly RSYNC_SSH="ssh -p ${HOSTINGER_SSH_PORT} -i ${HOSTINGER_SSH_KEY_FILE} -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${HOSTINGER_SSH_KNOWN_HOSTS_FILE}"

remote_checksum() {
  local relative_file="$1"
  ssh "${SSH_OPTIONS[@]}" "$REMOTE" \
    "test -f '${HOSTINGER_DOCUMENT_ROOT}/${relative_file}' && cksum '${HOSTINGER_DOCUMENT_ROOT}/${relative_file}' | awk '{print \$1 \":\" \$2}'"
}

remote_preflight="set -eu
command -v rsync >/dev/null
command -v cksum >/dev/null
command -v awk >/dev/null
command -v readlink >/dev/null
command -v find >/dev/null
test -d '${HOSTINGER_DOCUMENT_ROOT}'
test ! -L '${HOSTINGER_DOCUMENT_ROOT}'
test \"\$(readlink -f '${HOSTINGER_DOCUMENT_ROOT}')\" = \"\$HOME/${EXPECTED_DOCUMENT_ROOT}\"
# Hostinger may own .well-known for certificate validation. It is the only
# public_html exception and this deploy never reads, changes, or removes it.
if test -e '${HOSTINGER_DOCUMENT_ROOT}/.well-known'; then
  test -d '${HOSTINGER_DOCUMENT_ROOT}/.well-known'
  test ! -L '${HOSTINGER_DOCUMENT_ROOT}/.well-known'
fi"
for public_directory in "${PUBLIC_DIRS[@]}"; do
  remote_preflight+=$'\n'"if test -e '${HOSTINGER_DOCUMENT_ROOT}/${public_directory}'; then test -d '${HOSTINGER_DOCUMENT_ROOT}/${public_directory}' && test ! -L '${HOSTINGER_DOCUMENT_ROOT}/${public_directory}' && test -z \"\$(find '${HOSTINGER_DOCUMENT_ROOT}/${public_directory}' -type l -print -quit)\"; fi"
done
for public_file in "${PUBLIC_FILES[@]}"; do
  remote_preflight+=$'\n'"if test -e '${HOSTINGER_DOCUMENT_ROOT}/${public_file}'; then test -f '${HOSTINGER_DOCUMENT_ROOT}/${public_file}' && test ! -L '${HOSTINGER_DOCUMENT_ROOT}/${public_file}'; fi"
done
remote_preflight+=$'\n'"unexpected_entry=\$(find '${HOSTINGER_DOCUMENT_ROOT}' -mindepth 1 \\
  \\( -path '${HOSTINGER_DOCUMENT_ROOT}/.well-known' -o -path '${HOSTINGER_DOCUMENT_ROOT}/.well-known/*' \\) -prune -o"
for allowed_remote_path in "${ALLOWED_REMOTE_PATHS[@]}"; do
  remote_preflight+=" ! -path '${HOSTINGER_DOCUMENT_ROOT}/${allowed_remote_path}'"
done
remote_preflight+=$' \\\n  -print -quit)\n'"test -z \"\$unexpected_entry\""
printf '%s\n' "$remote_preflight" | sh -n
ssh "${SSH_OPTIONS[@]}" "$REMOTE" "$remote_preflight" || {
  printf 'Hostinger document-root preflight failed; no files were changed.\n' >&2
  exit 1
}

rollback_dir="$(mktemp -d)"
deployment_started=0

restore_on_failure() {
  local status=$?
  trap - EXIT

  if (( status != 0 && deployment_started == 1 )); then
    printf 'Deployment failed; restoring the previous Tradign payload.\n' >&2
    set +e
    for public_directory in "${PUBLIC_DIRS[@]}"; do
      if [[ -f "${rollback_dir}/existing-dir-${public_directory}" ]]; then
        rsync \
          --archive \
          --delete-delay \
          --delay-updates \
          --rsh="$RSYNC_SSH" \
          "${rollback_dir}/${public_directory}/" \
          "${REMOTE}:${HOSTINGER_DOCUMENT_ROOT}/${public_directory}/"
      else
        case "$public_directory" in
          _tools)
            ssh "${SSH_OPTIONS[@]}" "$REMOTE" \
              "rm -f -- \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/assets/favicon.svg' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/js/calculator.js' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/js/site.js' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/js/tools.js' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/styles/tokens.css' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/styles/reset.css' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/styles/primitives.css' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/styles/components.css'; \
               rmdir -- \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/assets' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/js' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools/styles' \
                '${HOSTINGER_DOCUMENT_ROOT}/_tools' 2>/dev/null || true"
            ;;
          calculator)
            ssh "${SSH_OPTIONS[@]}" "$REMOTE" \
              "rm -f -- '${HOSTINGER_DOCUMENT_ROOT}/calculator/index.html'; \
               rmdir -- '${HOSTINGER_DOCUMENT_ROOT}/calculator' 2>/dev/null || true"
            ;;
        esac
      fi
    done
    for public_file in "${PUBLIC_FILES[@]}"; do
      if [[ -f "${rollback_dir}/existing-file-${public_file}" ]]; then
        rsync --archive --rsh="$RSYNC_SSH" \
          "${rollback_dir}/${public_file}" \
          "${REMOTE}:${HOSTINGER_DOCUMENT_ROOT}/${public_file}"
      else
        ssh "${SSH_OPTIONS[@]}" "$REMOTE" \
          "rm -f -- '${HOSTINGER_DOCUMENT_ROOT}/${public_file}'"
      fi
    done
    set -e
  fi

  rm -rf -- "$rollback_dir"
  exit "$status"
}
trap restore_on_failure EXIT

for public_directory in "${PUBLIC_DIRS[@]}"; do
  if ssh "${SSH_OPTIONS[@]}" "$REMOTE" \
    "test -d '${HOSTINGER_DOCUMENT_ROOT}/${public_directory}'"
  then
    mkdir -p "${rollback_dir}/${public_directory}"
    : > "${rollback_dir}/existing-dir-${public_directory}"
    rsync --archive --rsh="$RSYNC_SSH" \
      "${REMOTE}:${HOSTINGER_DOCUMENT_ROOT}/${public_directory}/" \
      "${rollback_dir}/${public_directory}/"
  fi
done
for public_file in "${PUBLIC_FILES[@]}"; do
  if ssh "${SSH_OPTIONS[@]}" "$REMOTE" \
    "test -f '${HOSTINGER_DOCUMENT_ROOT}/${public_file}'"
  then
    : > "${rollback_dir}/existing-file-${public_file}"
    rsync --archive --rsh="$RSYNC_SSH" \
      "${REMOTE}:${HOSTINGER_DOCUMENT_ROOT}/${public_file}" \
      "${rollback_dir}/${public_file}"
  fi
done

deployment_started=1
for public_directory in "${PUBLIC_DIRS[@]}"; do
  rsync \
    --archive \
    --compress \
    --delete-delay \
    --delay-updates \
    --rsh="$RSYNC_SSH" \
    "${DIST_DIR}/${public_directory}/" \
    "${REMOTE}:${HOSTINGER_DOCUMENT_ROOT}/${public_directory}/"
done

# Publish support files before the homepage so it cannot reference old assets.
for public_file in "${PUBLIC_FILES[@]:0:4}"; do
  rsync --archive --compress --rsh="$RSYNC_SSH" \
    "${DIST_DIR}/${public_file}" \
    "${REMOTE}:${HOSTINGER_DOCUMENT_ROOT}/${public_file}"
done
rsync --archive --compress --rsh="$RSYNC_SSH" \
  "${DIST_DIR}/index.html" \
  "${REMOTE}:${HOSTINGER_DOCUMENT_ROOT}/index.html"

for relative_file in "${PUBLISHED_FILES[@]}"; do
  local_checksum="$(cksum "${DIST_DIR}/${relative_file}" | awk '{print $1 ":" $2}')"
  deployed_checksum="$(remote_checksum "$relative_file")"
  [[ "$local_checksum" == "$deployed_checksum" ]] || {
    printf 'Remote checksum mismatch for %s.\n' "$relative_file" >&2
    exit 1
  }
done

printf 'Tradign Hostinger payload verified.\n'

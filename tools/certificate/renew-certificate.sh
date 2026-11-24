#!/usr/bin/env bash
#
# Obtains the site's TLS certificate from Let's Encrypt, or renews it when it
# is close to expiring. Safe to run every day: nothing happens until the
# certificate has less than 30 days left. See README.md in this directory.
#
# Usage: sudo tools/certificate/renew-certificate.sh [--dry-run]
#
# Settings are environment variables, usually kept in the file named by
# CERT_CONFIG (default /etc/ubgf/certificate.conf), which is read as shell:
#
#   CERT_DOMAINS   Required. The site's domain names, comma-separated. The
#                  first one names the certificate.
#   CERT_EMAIL     Required the first time. Let's Encrypt sends expiry
#                  warnings to this address.
#   CERT_WEBROOT   Directory the web server serves at
#                  http://<domain>/.well-known/acme-challenge/. When unset,
#                  certbot answers the challenge itself and port 80 must be free.
#   CERT_RELOAD    Command run after a new certificate is installed.
#                  Default: systemctl reload nginx

set -euo pipefail

fail() {
  echo "renew-certificate: $*" >&2
  exit 1
}

dry_run=()
case "${1:-}" in
  '') ;;
  --dry-run) dry_run=(--dry-run) ;;
  *) fail "unknown option: $1 (the only option is --dry-run)" ;;
esac

config="${CERT_CONFIG:-/etc/ubgf/certificate.conf}"
if [[ -r "$config" ]]; then
  # shellcheck source=/dev/null
  source "$config"
fi

domains="${CERT_DOMAINS:-}"
reload="${CERT_RELOAD:-systemctl reload nginx}"
[[ -n "$domains" ]] || fail "CERT_DOMAINS is not set (in the environment or in $config)"
command -v certbot >/dev/null || fail "certbot is not installed"
[[ $EUID -eq 0 ]] || fail "must be run as root, since certbot writes to /etc/letsencrypt"

name="${domains%%,*}"

# How certbot proves to Let's Encrypt that this server answers for the domains.
if [[ -n "${CERT_WEBROOT:-}" ]]; then
  [[ -d "$CERT_WEBROOT" ]] || fail "CERT_WEBROOT is not a directory: $CERT_WEBROOT"
  challenge=(--webroot --webroot-path "$CERT_WEBROOT")
else
  challenge=(--standalone)
fi

if [[ -d "/etc/letsencrypt/live/$name" ]]; then
  # Renews only when the certificate is within 30 days of expiring, and runs
  # the reload command only when it did renew.
  certbot renew --cert-name "$name" --non-interactive --quiet \
    --deploy-hook "$reload" ${dry_run[@]+"${dry_run[@]}"}
else
  [[ -n "${CERT_EMAIL:-}" ]] || fail "CERT_EMAIL is not set; it is needed to obtain the first certificate"
  echo "renew-certificate: no certificate for $name yet, requesting one"
  certbot certonly --cert-name "$name" --domains "$domains" \
    --email "$CERT_EMAIL" --agree-tos --no-eff-email --non-interactive \
    "${challenge[@]}" --deploy-hook "$reload" ${dry_run[@]+"${dry_run[@]}"}
fi

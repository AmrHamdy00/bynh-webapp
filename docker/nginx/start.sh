#!/bin/sh
# Turns deploy/nginx.conf into this container's config and keeps the certificate current.
# Certificate, first match wins:  /etc/nginx/certs/custom/{fullchain,privkey}.pem (your own, e.g. Cloudflare origin)
#   → Let's Encrypt (/etc/letsencrypt/live/$DOMAIN, from the certbot service) → a self-signed one, so the site still starts.
set -eu
DOMAIN="${DOMAIN:-bynh.sa}"
CUR=/etc/nginx/certs/current
mkdir -p /etc/nginx/certs/custom "$CUR" /var/cache/nginx/bynh /var/www/certbot

pick_cert() {
  if [ -s /etc/nginx/certs/custom/fullchain.pem ] && [ -s /etc/nginx/certs/custom/privkey.pem ]; then src=/etc/nginx/certs/custom
  elif [ -s "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then src="/etc/letsencrypt/live/$DOMAIN"
  else
    src=/etc/nginx/certs/selfsigned
    if [ ! -s "$src/fullchain.pem" ]; then
      echo "[nginx] no certificate for $DOMAIN yet → self-signed for now (set LETSENCRYPT_EMAIL, or put yours in docker/certs/custom/)"
      mkdir -p "$src"
      openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=$DOMAIN" \
        -addext "subjectAltName=DNS:$DOMAIN,DNS:www.$DOMAIN,DNS:admin.$DOMAIN" \
        -keyout "$src/privkey.pem" -out "$src/fullchain.pem" 2>/dev/null
    fi
  fi
  new="$(cat "$src/fullchain.pem" "$src/privkey.pem" | md5sum)"
  old="$(cat "$CUR/fullchain.pem" "$CUR/privkey.pem" 2>/dev/null | md5sum || true)"
  [ "$new" = "$old" ] && return 1
  cp -L "$src/fullchain.pem" "$CUR/fullchain.pem" && cp -L "$src/privkey.pem" "$CUR/privkey.pem" && chmod 600 "$CUR/privkey.pem"
  echo "[nginx] certificate: $src"
  return 0
}
pick_cert || true

# deploy/nginx.conf → Docker: app container upstream, shared static files, this certificate, this domain, no IPv6 listeners
sed -e "s#server 127.0.0.1:3000#server app:3000#" \
    -e "s#/opt/bynh-web/public/#/srv/static/public/#g" \
    -e "s#/opt/bynh-web/.next/static/#/srv/static/next/#g" \
    -e "s#/etc/letsencrypt/live/bynh.sa/fullchain.pem#$CUR/fullchain.pem#g" \
    -e "s#/etc/letsencrypt/live/bynh.sa/privkey.pem#$CUR/privkey.pem#g" \
    -e "s#listen \[::\]:[0-9]*\( ssl http2\)\{0,1\};##g" \
    -e "/server_name\|return 301 https:\/\/bynh.sa/ s#bynh\.sa#$DOMAIN#g" \
    /etc/bynh/nginx.conf.template > /etc/nginx/conf.d/bynh.conf

# behind Cloudflare: real visitor IPs (deploy/cloudflare-realip.conf)
if [ "${BEHIND_CLOUDFLARE:-0}" = "1" ]; then cp /etc/bynh/cloudflare-realip.conf /etc/nginx/conf.d/00-cloudflare-realip.conf; else rm -f /etc/nginx/conf.d/00-cloudflare-realip.conf; fi

# pick up renewed / newly issued certificates
( while sleep 300; do pick_cert && nginx -s reload; done ) &
exec nginx -g 'daemon off;'

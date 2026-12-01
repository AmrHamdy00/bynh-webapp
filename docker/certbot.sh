#!/bin/sh
# Let's Encrypt certificate for DOMAIN, www.DOMAIN and admin.DOMAIN; checked for renewal twice a day.
# nginx (docker/nginx/start.sh) notices a new certificate within 5 minutes and reloads.
if [ -z "${EMAIL:-}" ]; then echo "LETSENCRYPT_EMAIL not set: no automatic certificate (nginx uses yours or a self-signed one)"; exec sleep infinity; fi
sleep 20   # let nginx start answering the challenge
while :; do
  if [ ! -s "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
    certbot certonly --webroot -w /var/www/certbot -n --agree-tos -m "$EMAIL" --cert-name "$DOMAIN" \
      -d "$DOMAIN" -d "www.$DOMAIN" -d "admin.$DOMAIN" \
      || echo "certificate request failed — do $DOMAIN, www.$DOMAIN and admin.$DOMAIN point to this server, with ports 80/443 open?"
  else
    certbot renew --webroot -w /var/www/certbot -q
  fi
  sleep 43200
done

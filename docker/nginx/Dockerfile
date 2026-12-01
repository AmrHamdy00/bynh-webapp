# nginx for the Docker stack: the same config as a plain server (deploy/nginx.conf), adapted at start.
FROM nginx:1.27-alpine
RUN apk add --no-cache openssl
COPY deploy/nginx.conf /etc/bynh/nginx.conf.template
COPY deploy/cloudflare-realip.conf /etc/bynh/cloudflare-realip.conf
COPY docker/nginx/start.sh /start.sh
RUN chmod +x /start.sh && rm -f /etc/nginx/conf.d/default.conf
CMD ["/start.sh"]

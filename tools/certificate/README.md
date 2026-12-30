# The TLS certificate from Let's Encrypt

Obtains the site's certificate the first time it runs, and renews it afterwards. It is a wrapper around [certbot](https://certbot.eff.org/), which must be installed on the server.

```sh
sudo tools/certificate/renew-certificate.sh --dry-run   # rehearse against Let's Encrypt's test service
sudo tools/certificate/renew-certificate.sh
```

It is meant to be run periodically. Running it every day is right: certbot does nothing until the certificate has less than 30 days left (certificates last 90), and the web server is reloaded only when a new certificate was installed.

## Where this fits

The Node server does not speak HTTPS itself. In production a web server such as nginx sits in front of it, holds the certificate and forwards requests to the port the Node server listens on; that is why an `https://` `PUBLIC_URL` turns on `trust proxy`. This script keeps that web server's certificate current. The certificate ends up in `/etc/letsencrypt/live/<first domain>/` (`fullchain.pem` and `privkey.pem`), which is where the web server's configuration should point.

## Settings

The script reads `/etc/ubgf/certificate.conf` if it exists (another file can be named with `CERT_CONFIG`), or takes the same variables from the environment:

```sh
# /etc/ubgf/certificate.conf
CERT_DOMAINS="example.org,www.example.org"
CERT_EMAIL="webmaster@example.org"
CERT_WEBROOT="/var/www/letsencrypt"
CERT_RELOAD="systemctl reload nginx"
```

| variable | meaning |
| --- | --- |
| `CERT_DOMAINS` | Required. The site's domain names, comma-separated. The first one names the certificate. |
| `CERT_EMAIL` | Required for the first certificate. Let's Encrypt sends expiry warnings there. |
| `CERT_WEBROOT` | A directory that the web server serves at `http://<domain>/.well-known/acme-challenge/`. Let's Encrypt checks that you control the domain by fetching a file that certbot puts there. Without this setting certbot answers on port 80 itself, which only works when no web server is using that port. |
| `CERT_RELOAD` | The command that makes the web server pick up a new certificate. Default: `systemctl reload nginx`. |

With nginx, the `CERT_WEBROOT` directory is served by a block like this in the port 80 server:

```nginx
location /.well-known/acme-challenge/ {
    root /var/www/letsencrypt;
}
```

## Running it periodically

With cron, as root (`sudo crontab -e`), once a day at an arbitrary minute:

```cron
17 3 * * * /srv/ubgf/tools/certificate/renew-certificate.sh >> /var/log/ubgf-certificate.log 2>&1
```

The script is silent when there is nothing to do, and exits with an error status and a message when something is wrong, so the log only grows when it matters.

## Things to know

- It must run as root, because certbot writes to `/etc/letsencrypt`.
- Port 80 must be reachable from the internet for the domain, also when the site itself only uses HTTPS.
- Use `--dry-run` when trying things out. Let's Encrypt limits how many real certificates a domain may request per week, and failed attempts count against a separate limit.
- Many certbot packages install their own timer that renews all certificates. That timer and this script do not conflict, but only this script reloads the web server with `CERT_RELOAD`.
- `CERT_DOMAINS` is read when the first certificate is requested. Once it exists the script only renews it, and a name added to `CERT_DOMAINS` later is not added to it. To add one, run certbot once with the full list and `--expand`, keeping the certificate's name (the first domain); later renewals keep every name:

  ```sh
  sudo certbot certonly --cert-name example.org --domains example.org,www.example.org,new.example.org \
    --expand --webroot --webroot-path /var/www/letsencrypt
  ```
- Every name must point at this server when the certificate is requested: Let's Encrypt checks each one, and one failing name fails the whole request.

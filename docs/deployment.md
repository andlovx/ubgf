# Deploying the site

How to run the site in production. The Node server itself has few requirements; this document describes one complete setup around it: a Linux server with systemd, nginx in front, and a certificate from Let's Encrypt. Other setups work too, as long as they meet the requirements in the first section.

The examples use `/srv/ubgf` for the code and the content, `/var/lib/ubgf` for the database, a system user named `ubgf`, and `ubgf.example.org` as the domain. Replace them with your own.

## What the site needs

- **Node 22 or later**, and a C++ build toolchain during `npm ci`: the SQLite library (`better-sqlite3`) is compiled if no prebuilt binary fits the machine. On Debian and Ubuntu that is `build-essential` and `python3`.
- **One long-running process.** `node server/dist/index.js` serves the API, the login routes, the uploaded images and the built client. There is no separate web application server and no external database.
- **HTTPS in front of it.** The Node server speaks plain HTTP on `PORT`. A web server (here nginx) must terminate HTTPS and forward to it, setting `X-Forwarded-Proto`. Login does not work over plain HTTP in production: with an `https://` `PUBLIC_URL` the session cookie is marked secure.
- **A writable place for data** that survives updates and is backed up: the SQLite database, the pages and the uploaded images.
- **Outbound access** to Google and Facebook, for login, and to GitHub, for the content.
- **Git 2.38 or later**, for committing the content.

Run a single instance. Sessions and users live in one SQLite file and rendered pages are cached in the process, so several instances behind a load balancer would not see each other's changes.

## Where the data lives

Three things change while the site runs:

| what | default location | setting |
| --- | --- | --- |
| Database: users, sessions, settings and the club's library (books, loans, books to buy) | `data/ubgf.sqlite` | `DATABASE_FILE` |
| Pages, as Markdown files | `content/pages/` | `PAGES_DIR` |
| Uploaded images | `content/images/` | `IMAGES_DIR` |
| Players and tournaments | `content/results/` | `RESULTS_DIR` |

The pages, images and results are content, and stay in the checkout, `/srv/ubgf/content`, where git tracks them. With `CONTENT_GIT_SYNC=1` the site commits every change made to them in the browser and pushes it to GitHub, so the repository always has the site's content. Only the database is kept elsewhere, in `/var/lib/ubgf`: it holds personal data and is never committed.

### How the content is exchanged with GitHub

- A change made on the site is committed at once, with the editor's name as author (never their email address), and pushed about ten seconds later. If GitHub cannot be reached the commits wait on the server; the site tries again every five minutes.
- **What others push to `master` is fetched every five minutes.** Changes to `content/` then go live without any further step, so a mistake pushed there is published too. Changes to the code only update the source files: they do not run until the site is built and restarted (see Updating).
- The site merges, and never rebases or force-pushes. If the same lines have been changed both on the site and on GitHub it merges nothing: the live page stays as it is, changes go on being committed on the server, and a warning is shown under Admin until someone has resolved it (see "Resolving a conflict").
- Everything is pushed, drafts and pages for members included, and deleted text and images remain in the history. Keep the repository private.

Without `CONTENT_GIT_SYNC` the site leaves git alone, and changes made in the browser are uncommitted changes in the checkout.

## First installation

### 1. User, directories and code

```sh
sudo useradd --system --home /srv/ubgf --shell /usr/sbin/nologin ubgf
sudo mkdir -p /srv/ubgf /var/lib/ubgf
sudo chown ubgf:ubgf /srv/ubgf /var/lib/ubgf

# The key the site reads and writes the repository with
sudo mkdir -p /etc/ubgf
sudo ssh-keygen -t ed25519 -N '' -C 'ubgf site' -f /etc/ubgf/deploy_key
sudo touch /etc/ubgf/known_hosts
sudo chown ubgf:ubgf /etc/ubgf/deploy_key /etc/ubgf/known_hosts
sudo cat /etc/ubgf/deploy_key.pub
```

Add the public key on GitHub, under the repository's Settings → Deploy keys, with **Allow write access**. If `master` is protected, the rule must let the deploy key push. The key can write to the whole repository, code included, so keep it on the server only. It lives in `/etc/ubgf` because the home directory of `ubgf` is the checkout.

```sh
sudo -u ubgf git clone \
  -c core.sshCommand='ssh -i /etc/ubgf/deploy_key -o IdentitiesOnly=yes -o UserKnownHostsFile=/etc/ubgf/known_hosts' \
  git@github.com:<owner>/<repository>.git /srv/ubgf
cd /srv/ubgf
sudo -u ubgf npm ci
sudo -u ubgf npm run build
```

The first connection asks whether to trust GitHub's host key: compare it with the fingerprints GitHub publishes, and answer yes. The site itself can never answer that question. `-c core.sshCommand` is saved in the clone, so the site and `git pull` use the same key.

`npm run build` compiles the server to `server/dist` and the client to `client/dist`. The development dependencies are needed for it, so do not pass `--omit=dev` to `npm ci`.

### 2. Configuration

Create `/srv/ubgf/.env`, readable only by the `ubgf` user since it holds secrets (`chmod 600`). `.env.example` documents every variable; in production it looks like this:

```sh
PORT=3000
PUBLIC_URL=https://ubgf.example.org
SESSION_SECRET=<output of: openssl rand -hex 32>

SUPER_USERS="Anna Andersson <anna@example.org>"

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
FACEBOOK_CLIENT_ID=...
FACEBOOK_CLIENT_SECRET=...

DATABASE_FILE=/var/lib/ubgf/ubgf.sqlite

CONTENT_GIT_SYNC=1
```

- `PUBLIC_URL` is the address visitors use, without a trailing slash. The login callback addresses are built from it, and its `https://` is what turns on secure cookies.
- `SESSION_SECRET` is required in production; the server refuses to start without it. Changing it later logs everyone out.
- `SUPER_USERS` lists the root users as `Name <email>`. At least one is needed: nobody else can log in until a root user or an administrator has added them under Admin.
- `CONTENT_GIT_SYNC=1` commits and pushes changes to the content, on the branch `CONTENT_GIT_BRANCH` names (`master` by default), which must be the one checked out. Leave `PAGES_DIR`, `IMAGES_DIR` and `RESULTS_DIR` unset: the server refuses to start with content outside the repository.
- `DEV_LOGIN` has no effect in production, whatever it is set to.

`NODE_ENV=production` is set by the service in the next step. It makes the server serve the built client and require the session secret.

The server reads `.env` only when it starts. After changing it, restart the site (`sudo systemctl restart ubgf`); until then the old values stay in effect. The journal shows what a start found: it warns, for example, when no login provider is configured.

### 3. Login providers

A provider is offered on the login page when both its values are set. Register the site with each provider you want, and give it this callback address:

| provider | where | callback address |
| --- | --- | --- |
| Google | Google Cloud Console, an OAuth client of type "Web application" | `https://ubgf.example.org/auth/google/callback` |
| Facebook | Meta for Developers, an app with Facebook Login | `https://ubgf.example.org/auth/facebook/callback` |

The address must match `PUBLIC_URL` exactly, including `https` and the host name. The site asks for the user's name, email address and picture only. `login-providers.md` goes through the registration with each provider step by step.

An account is identified by its email address, so users log in with a Google or Facebook account that has the address they were added with.

### 4. The service

`/etc/systemd/system/ubgf.service`:

```ini
[Unit]
Description=UBGF website
After=network.target

[Service]
User=ubgf
WorkingDirectory=/srv/ubgf
Environment=NODE_ENV=production
ExecStart=/usr/bin/node server/dist/index.js
Restart=on-failure
# Let the site finish a git command that is running when it is stopped.
KillMode=mixed

[Install]
WantedBy=multi-user.target
```

`ExecStart` must name the `node` program by its full path, since systemd does not search your `PATH`. `/usr/bin/node` is where a distribution's package or NodeSource puts it; if you installed Node another way, such as unpacking it under `/opt`, use the path `command -v node` prints. With the wrong path the service fails at once with status `203/EXEC`.

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now ubgf
systemctl status ubgf
curl -s http://localhost:3000/api/me     # {"user":null,"providers":["google","facebook"]}
```

The server reads `/srv/ubgf/.env` itself. On its first start it creates the database. It logs to the journal (`journalctl -u ubgf`), and warns there at startup when no login provider or no root user is configured.

### 5. nginx, for port 80

nginx refuses its whole configuration while a server block names a certificate that does not exist, and then keeps running the configuration it had, or does not start at all. So set it up in two steps: first port 80 alone, which is all Let's Encrypt needs to check the domain, then HTTPS once the certificate exists.

The domain must already point at this server: an A record (and AAAA, for IPv6) for every name the site will use, `www` too if it is to work.

`/etc/nginx/sites-available/ubgf`, for now:

```nginx
server {
    listen 80;
    server_name ubgf.example.org;

    # Let's Encrypt checks the domain here; see the certificate step.
    location /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
    }
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Link it into `sites-enabled`, remove the default site, and check that nginx serves the directory Let's Encrypt will look in:

```sh
sudo ln -s /etc/nginx/sites-available/ubgf /etc/nginx/sites-enabled/ubgf
sudo rm -f /etc/nginx/sites-enabled/default
sudo mkdir -p /var/www/letsencrypt/.well-known/acme-challenge
echo ok | sudo tee /var/www/letsencrypt/.well-known/acme-challenge/test
sudo nginx -t && sudo systemctl reload nginx
curl -i http://ubgf.example.org/.well-known/acme-challenge/test     # 200 and "ok"
```

Do not go on until the last command answers `ok`: the certificate step fails in the same way otherwise.

### 6. The certificate, then HTTPS

Obtain the certificate with the script in `tools/certificate/` (its README has the details). `CERT_DOMAINS` takes several names, comma-separated (`"ubgf.example.org,www.ubgf.example.org"`); the first names the certificate. Choose them now: once the certificate exists the script only renews it, and a name added later needs certbot's `--expand` (see the README).

```sh
sudo tee /etc/ubgf/certificate.conf <<'EOF'
CERT_DOMAINS="ubgf.example.org"
CERT_EMAIL="webmaster@example.org"
CERT_WEBROOT="/var/www/letsencrypt"
EOF

sudo /srv/ubgf/tools/certificate/renew-certificate.sh --dry-run
sudo /srv/ubgf/tools/certificate/renew-certificate.sh
```

Run the real request only after the dry run has succeeded: Let's Encrypt allows five failed validations per name per hour, and dry runs do not count.

Then replace `/etc/nginx/sites-available/ubgf` with the full configuration, port 80 now redirecting to HTTPS:

```nginx
server {
    listen 80;
    server_name ubgf.example.org;

    # Let's Encrypt checks the domain here when renewing.
    location /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
    }
    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    server_name ubgf.example.org;

    ssl_certificate     /etc/letsencrypt/live/ubgf.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/ubgf.example.org/privkey.pem;

    # Image uploads are up to 10 MB; nginx allows 1 MB unless told otherwise.
    client_max_body_size 12m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```sh
sudo nginx -t && sudo systemctl reload nginx
```

- `X-Forwarded-For` gives the site the visitor's IP address, which the password login uses to slow down guessing from one address. Without it every visitor seems to come from nginx, and 20 wrong passwords from anyone would lock password login for everyone for a while. The site trusts the header only when `PUBLIC_URL` is an `https://` address, as in this setup.
- `X-Forwarded-Proto` matters. The server trusts it (from one proxy) to know that the visitor used HTTPS, and will not set the session cookie otherwise. If login appears to succeed but the visitor is still logged out, check this header first.
- Without `client_max_body_size`, uploading an image larger than 1 MB fails with an error from nginx, not from the site.
- Keep port 3000 closed to the internet, so the Node server is only reachable through nginx.

Last, have cron renew the certificate (`sudo crontab -e`); the script renews only within 30 days of expiry, and reloads nginx when it did:

```cron
17 3 * * * /srv/ubgf/tools/certificate/renew-certificate.sh >> /var/log/ubgf-certificate.log 2>&1
```

### 7. First login

Log in as one of the `SUPER_USERS`: with Google or Facebook, or with a password. Without Google and Facebook set up, give the root user a password on the server first:

```sh
cd /srv/ubgf
sudo -u ubgf npm run password:set -- anna@example.org
```

Then, under Admin:

- add the other users and administrators,
- check the site title, the start page and the main menu.

The club's library is kept in the database, so it does not come with the repository. To bring over the books, the loans and the books to buy from the club's spreadsheet, export the spreadsheet as CSV, copy it to the server and import it once; `tools/library/README.md` describes the file:

```sh
cd /srv/ubgf
sudo -u ubgf npm run library:import -- /tmp/books.csv
```

The import refuses to run when the library already has books, so it cannot add them twice. From then on the library is kept only under Admin → Bibliotek.

## Updating

```sh
cd /srv/ubgf
sudo systemctl stop ubgf
sudo -u ubgf git pull --no-rebase
sudo -u ubgf npm ci
sudo -u ubgf npm run build
sudo systemctl start ubgf
```

- The site is stopped first so that it does not run git at the same time. `--no-rebase` merges, in case changes made on the site are waiting to be pushed.
- **"Already up to date" does not mean that the new code is running.** The site fetches from GitHub itself, so the source may have arrived earlier; it runs only after the build and the restart. Always do every step.
- For the same reason, update the site before running one of the command-line tools (`npm run results:rebuild` and the others) if new code may have arrived: they run from the source.
- Database changes are applied automatically when the server starts. They only go forwards, so take a backup before an update that changes the database (the commit will touch `MIGRATIONS` in `server/src/Db.ts`).
- The site is down while it is built, a minute or so. Logged-in users stay logged in, since sessions are in the database.
- New variables are described in `.env.example`; compare it with your `.env` after pulling.

### Moving the content into the checkout

An installation made before `CONTENT_GIT_SYNC` existed has its live content in `/var/lib/ubgf`. To move it, first make the deploy key as in step 1 and name it in the existing checkout:

```sh
cd /srv/ubgf
sudo -u ubgf git config core.sshCommand 'ssh -i /etc/ubgf/deploy_key -o IdentitiesOnly=yes -o UserKnownHostsFile=/etc/ubgf/known_hosts'
sudo -u ubgf git remote set-url origin git@github.com:<owner>/<repository>.git
```

Then stop the site, back up, and copy the live content over the checkout's:

```sh
sudo systemctl stop ubgf
sudo cp -a /var/lib/ubgf /var/lib/ubgf.backup
sudo -u ubgf git pull --no-rebase
sudo -u ubgf cp -r /var/lib/ubgf/pages /var/lib/ubgf/images /var/lib/ubgf/results content/
sudo -u ubgf git status
sudo -u ubgf git diff
```

Review the differences: the live content replaces what the repository had, so a change made only in the repository shows up as undone. Restore such files with `git checkout -- <file>`. Files deleted on the site are still in the checkout; delete them there too. Then commit, remove `PAGES_DIR`, `IMAGES_DIR` and `RESULTS_DIR` from `.env`, add `CONTENT_GIT_SYNC=1`, and build and start as under Updating:

```sh
sudo -u ubgf git add content
sudo -u ubgf git -c user.name='UBGF webbplats' -c user.email=site@ubgf.invalid commit -m 'Bring over the content of the live site'
```

When the site has run well for a while, remove `pages`, `images` and `results` from `/var/lib/ubgf`, and the backup.

### Resolving a conflict

When Admin says that the same content has been changed both here and on GitHub:

```sh
cd /srv/ubgf
sudo systemctl stop ubgf
sudo -u ubgf git fetch
sudo -u ubgf git -c user.name='UBGF webbplats' -c user.email=site@ubgf.invalid merge origin/master
```

Git names the files in conflict. Edit each one, or keep one side of it: `git checkout --ours <file>` for the site's version, `--theirs` for GitHub's. Then, all as the `ubgf` user, `git add` the files and run `git commit` with the same two `-c` settings. Start the site again; it pushes the result. Do not start it before the merge is committed, since visitors would see the conflict markers.

If the conflict is in the results (`content/results`, or pages written by "Räkna om allt"), settle the files in `content/results` first, take either side of the pages, and press "Räkna om allt" once the site runs.

## Backups

Back up `/var/lib/ubgf` and `/srv/ubgf/.env`. The code and the content can be recreated from the repository, as long as Admin shows no warning that changes are waiting. A new deploy key can be made at any time.

The database is in use while the site runs, and it keeps recent changes in a second file beside it (`ubgf.sqlite-wal`). Copying only `ubgf.sqlite` can therefore give an incomplete backup. Either stop the service while copying the directory, or copy the whole directory including the `-wal` and `-shm` files and accept that the newest changes may be missing.

To restore: stop the service, put the directory back, start the service.

## Troubleshooting

| symptom | likely cause |
| --- | --- |
| The service fails at once with status `203/EXEC` | `ExecStart` names a `node` that does not exist; use the path `command -v node` prints. |
| The service stops at once with "SESSION_SECRET must be set in production" | `.env` is missing, unreadable for the `ubgf` user, or has no secret. |
| The service stops with a message about `SUPER_USERS` | An entry is not written as `Name <email>`. |
| The login page says no login provider is configured | No provider has both its id and its secret set. |
| `nginx -t` fails with "cannot load certificate" | A server block names a certificate that does not exist yet, often the HTTPS block enabled before the certificate step, or one still naming `ubgf.example.org`. Enable only the port 80 block until the certificate exists. |
| Let's Encrypt reports 404 for `/.well-known/acme-challenge/…` | nginx does not serve `/var/www/letsencrypt` for that name: another site (often `default`) answers, `server_name` does not match, or nginx still runs an older configuration because `nginx -t` fails. Check with the test file in step 5. |
| Let's Encrypt reports "Connection refused" | nginx is not running (often after a failed restart; see `systemctl status nginx`), or port 80 is closed in the server's firewall. |
| Let's Encrypt reports another IP address than the server's | The name's DNS record still points elsewhere, such as the old web hosting. Change the A record, or leave that name out of `CERT_DOMAINS` for now. |
| A change to `.env` has no effect | The site was not restarted after it: `sudo systemctl restart ubgf`. |
| Google answers "Error 401: invalid_client" | The client ID in `.env` is not the one in Google Cloud Console, often cut off when copied. A complete one starts with the project's number and a hyphen and ends with `.apps.googleusercontent.com`; the address `/auth/google` redirects to shows the one the site sends (`curl -sI https://ubgf.example.org/auth/google`). |
| The provider shows a "redirect URI mismatch" error | The callback address registered with the provider differs from `PUBLIC_URL` plus `/auth/<provider>/callback`. |
| Login returns to the site, still logged out | nginx does not send `X-Forwarded-Proto`, or `PUBLIC_URL` is not the `https://` address visitors use. |
| "Inloggningen misslyckades" for a person who should have access | They are not added under Admin, or their Google or Facebook account uses another email address than the one they were added with. |
| "För många försök" for everyone at once | The site sees nginx's address for all visitors: `X-Forwarded-For` is missing, or `PUBLIC_URL` is not `https://`, so the header is not trusted. |
| A root user has forgotten their password | Set a new one on the server with `npm run password:set -- <email>`. |
| Uploading a large image fails | `client_max_body_size` is missing in nginx. |
| The site shows a blank page or "Cannot GET /" | `NODE_ENV=production` is not set, or the client was not built. |
| The service stops with a message about `CONTENT_GIT_SYNC` | `PAGES_DIR`, `IMAGES_DIR` or `RESULTS_DIR` names a directory outside the repository. Remove them from `.env`. |
| Admin warns that changes have not been sent to GitHub | The warning gives the reason, and `journalctl -u ubgf` has git's own message after "Content sync:". "Permission denied (publickey)": the key is not added on GitHub, or not readable for `ubgf`. "Host key verification failed": connect once by hand, `sudo -u ubgf git fetch` in `/srv/ubgf`. "read only": the deploy key lacks write access. |
| The journal says that `index.lock` exists | A git command was interrupted. Check that no git command is running, then delete `/srv/ubgf/.git/index.lock`. |

# Deploy GRII on Ubuntu

Point the public domain at the VPS. Allow inbound TCP ports 80 and 443 for Caddy and restrict SSH to administrators. Keep ports 3000 and 5432 private.

1. Install Caddy from its stable Ubuntu package and Bun at `/usr/local/bin/bun`. Install native PostgreSQL 18, create a login role with a fresh password, and make it the database owner. [Caddy packages](https://caddyserver.com/docs/install#debian-ubuntu-raspbian) · [Bun installation](https://bun.sh/docs/installation) · [PostgreSQL packages](https://www.postgresql.org/download/linux/ubuntu/)

   ```sh
   sudo apt install postgresql-common
   sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh
   sudo apt install postgresql-18
   sudo -u postgres createuser --pwprompt churchapp
   sudo -u postgres createdb --owner=churchapp churchapp
   ```

2. Create a system user named `grii` with a writable home directory. Place the checkout in `/srv/grii/app`, owned by that user. From the repository root, create the private API environment file on first install.

   ```sh
   sudo install -o grii -m 600 .env.example .env
   sudo -u grii -e .env
   sudo install -d -o grii -g grii -m 750 /var/lib/grii/uploads
   ```

   Set `NODE_ENV=production`, `MAIL_TRANSPORT=smtp`, and `API_PORT=3000`. Set `DATABASE_URL` to the local `churchapp` database using the role's URL-encoded password. Generate `HMAC_KEY` with `openssl rand -base64 32`. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `MAIL_FROM` for the sending account. Remove `TEST_DATABASE_URL`. `IP_CODES_PER_HOUR` (default 60) and `IP_SUBMITS_PER_HOUR` (default 30) cap code requests and form submissions per visitor address; `IP_LOGINS_PER_MINUTE` (default 60) caps sign-in attempts the same way; raise them if a registration drive or a busy Sunday on church Wi-Fi hits the limit, then restart `grii-api`.

   Set `UPLOAD_DIR=/var/lib/grii/uploads`. The API service can write to this directory, and the backup service can read it through the `grii` group. Caddy limits request bodies to 6 MB for person photos and event covers, which allows multipart overhead above the API's 5 MiB photo limit, and to 1 MB for every other API path. [Caddy request body directive](https://caddyserver.com/docs/caddyfile/directives/request_body)

3. Install dependencies, build the SPA, and migrate the database. Install the API unit and the static files. On Ubuntu x64, sharp uses prebuilt binaries and needs no additional system packages. [Sharp installation](https://sharp.pixelplumbing.com/install/)

   ```sh
   sudo -Hu grii env NODE_ENV=development /usr/local/bin/bun install --frozen-lockfile
   sudo -Hu grii /usr/local/bin/bun run build
   sudo -Hu grii /usr/local/bin/bun run db:migrate
   sudo install -d -m 755 /srv/grii/web
   sudo cp -R apps/web/build/. /srv/grii/web/
   sudo install -m 644 deploy/grii-api.service /etc/systemd/system/
   sudo install -m 644 deploy/Caddyfile /etc/caddy/Caddyfile
   ```

4. Set `DOMAIN` to the public hostname. After every web deploy, recompute the hash and update the Caddy systemd drop-in because each build changes the inline startup script. Plan B adds the theme script as an external file at `/theme.js`, so it needs no hash.

   ```sh
   DOMAIN=church.example.org
   SPA_SCRIPT_SHA256=$(bun -e '
     const html = await Bun.file("/srv/grii/web/index.html").text();
     const s = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
     if (s.length !== 1) throw new Error("expected exactly one inline script");
     const script = s[0][1];
     console.log(new Bun.CryptoHasher("sha256").update(script).digest("base64"));
   ') &&
   export DOMAIN SPA_SCRIPT_SHA256 &&
   caddy validate --config deploy/Caddyfile &&
   sudo install -d /etc/systemd/system/caddy.service.d &&
   printf '[Service]\nEnvironment=DOMAIN=%s\nEnvironment=SPA_SCRIPT_SHA256=%s\n' "$DOMAIN" "$SPA_SCRIPT_SHA256" | sudo tee /etc/systemd/system/caddy.service.d/grii.conf >/dev/null &&
   sudo systemctl daemon-reload &&
   sudo systemctl enable grii-api caddy &&
   sudo systemctl restart grii-api caddy &&
   curl --fail "https://$DOMAIN/api/health"
   ```

The health endpoint returns `{"ok":true}`. A fresh production database starts with zero staff accounts. First-superadmin provisioning in production requires a separate procedure.

## Backups

Church data is never deleted, so a lost disk loses everything. Install the nightly backup. It writes a database dump and an archive of the uploads directory to `/var/backups/grii` at 02:00 Jakarta time and keeps both for 14 days.

```sh
sudo install -d -o postgres -m 700 /var/backups/grii
sudo install -m 644 deploy/grii-backup.service deploy/grii-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now grii-backup.timer
sudo systemctl start grii-backup.service
ls -l /var/backups/grii
```

These backups sit on the same disk as the database. Copy `/var/backups/grii` off the server every day, for example with the VPS provider's snapshot service or an `rsync` to another machine.

Test a restore at least once a quarter, into a scratch database:

```sh
sudo -u postgres createdb churchapp_restore_test
sudo -u postgres pg_restore --dbname=churchapp_restore_test /var/backups/grii/churchapp-YYYY-MM-DD.dump
sudo -u postgres psql churchapp_restore_test -c 'select count(*) from people'
sudo -u postgres dropdb churchapp_restore_test
```

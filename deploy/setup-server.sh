#!/usr/bin/env bash
# First setup of a fresh Ubuntu 26.04 server, run once as root:
#
#   scp deploy/setup-server.sh root@<server>:   (from a checkout of this repository)
#   bash setup-server.sh admin.example.com
#
# Installs Docker with Compose (Ubuntu's packages), turns on automatic security updates with a
# nightly reboot window and the firewall (SSH, HTTP, HTTPS only), adds 2 GB of swap, creates the
# `deploy` user that GitHub Actions signs in as, and prepares /opt/amin with a fresh .env. Prints
# what goes into GitHub and DNS. Running it again changes nothing that is already in place, and
# prints the deploy key again until it has been printed once in full.
set -euo pipefail

DOMAIN=${1:?usage: setup-server.sh <domain of the admin panel>}
APP_DIR=/opt/amin
DEPLOY_USER=deploy
# The private half of the deploy key waits here (root only) until it has been printed.
PENDING_KEY=/root/.amin-deploy-key

[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }
log() { printf '\n== %s\n' "$*"; }

log "packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
# cron runs the nightly backups (backup.sh).
apt-get install -yq docker.io docker-compose-v2 ufw unattended-upgrades openssl curl cron
# live-restore: an update of Docker itself (unattended upgrades) does not stop the containers.
systemctl enable --now docker
if [ ! -f /etc/docker/daemon.json ]; then
  printf '{\n  "live-restore": true,\n  "log-driver": "json-file",\n  "log-opts": { "max-size": "10m", "max-file": "5" }\n}\n' \
    >/etc/docker/daemon.json
  # Only now, before any container exists: a later run never restarts Docker.
  systemctl restart docker
fi

log "automatic security updates; reboot when one needs it, at 22:30 UTC (04:30 in Bishkek)"
# The reboot time is the server's local time: the server keeps UTC.
timedatectl set-timezone Etc/UTC
cat >/etc/apt/apt.conf.d/52amin-unattended <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "22:30";
CONF
dpkg-reconfigure -f noninteractive unattended-upgrades

log "firewall: SSH, HTTP, HTTPS (HTTP/3 too)"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

if ! swapon --show | grep -q .; then
  log "swap: 2 GB"
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

if [ -s /root/.ssh/authorized_keys ]; then
  log "SSH: keys only (a key for root is already in place)"
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' >/etc/ssh/sshd_config.d/10-keys-only.conf
  sshd -t
  systemctl try-reload-or-restart ssh.service
else
  log "WARNING: root has no SSH key, so signing in with a password stays possible."
  echo "Add your key to /root/.ssh/authorized_keys and run this script again to switch passwords off."
fi

log "user $DEPLOY_USER (in the docker group: it controls every container, as root would)"
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$DEPLOY_USER"
fi
usermod -aG docker "$DEPLOY_USER"
home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$home/.ssh"
if [ ! -s "$home/.ssh/authorized_keys" ] && [ ! -f "$PENDING_KEY" ]; then
  # A key only GitHub Actions uses; its private half is printed below and then deleted.
  ssh-keygen -q -t ed25519 -N '' -C "github-actions-deploy@$DOMAIN" -f "$PENDING_KEY"
fi
if [ -f "$PENDING_KEY" ]; then
  # The deploy needs no forwarding: a leaked key must not become a tunnel into the server.
  # Rewritten whole from the pending key, so a rerun does not add a second line.
  printf 'no-port-forwarding,no-agent-forwarding,no-X11-forwarding %s\n' "$(cat "$PENDING_KEY.pub")" \
    >"$home/.ssh/authorized_keys"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$home/.ssh/authorized_keys"
  chmod 600 "$home/.ssh/authorized_keys"
fi

log "$APP_DIR"
install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "$APP_DIR/backups"
if [ ! -f "$APP_DIR/.env" ]; then
  password=$(openssl rand -hex 24)
  [ -n "$password" ] || { echo "could not generate the database password" >&2; exit 1; }
  umask 077
  printf 'DOMAIN=%s\nPOSTGRES_PASSWORD=%s\n' "$DOMAIN" "$password" >"$APP_DIR/.env"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR/.env"
else
  current_domain=$(sed -n 's/^DOMAIN=//p' "$APP_DIR/.env")
  if [ "$current_domain" != "$DOMAIN" ]; then
    log "WARNING: $APP_DIR/.env keeps DOMAIN=$current_domain, not $DOMAIN (it is never rewritten)."
    echo "To change the domain, edit DOMAIN in $APP_DIR/.env. Before the first deploy (no APP_IMAGE"
    echo "in .env yet) that is enough; after it, also run, not while a deploy is running:"
    echo "  cd $APP_DIR && sudo -u $DEPLOY_USER docker compose up -d --no-deps caddy"
  fi
fi

log "done"
ip=$(curl -fsS4 --max-time 10 https://ifconfig.me || hostname -I | cut -d' ' -f1)
cat <<NEXT

Next steps:

1. DNS: only an A record  $DOMAIN -> $ip  — no AAAA record. Over IPv6 every client would reach
   the application as one address (the Docker network is IPv4), and one client could then lock
   sign-in for all of them.

2. GitHub, repository Kubatbek-A/amintravel -> Settings -> Environments -> production
   (create it; Deployment branches and tags: Selected -> main):
   - environment variable DEPLOY_HOST = $ip
   - environment secret   DEPLOY_KNOWN_HOSTS = the lines between the markers:
NEXT
echo '-----BEGIN KNOWN HOSTS-----'
# Straight from the host key files: no connection needed, nothing to intercept.
for key in /etc/ssh/ssh_host_*_key.pub; do
  printf '%s %s\n' "$ip" "$(cut -d' ' -f1,2 "$key")"
done
echo '-----END KNOWN HOSTS-----'
if [ -f "$PENDING_KEY" ]; then
  echo '   - environment secret   DEPLOY_SSH_KEY = the private key below, markers included:'
  cat "$PENDING_KEY"
  rm -f "$PENDING_KEY" "$PENDING_KEY.pub"
  echo '   (printed once: it has been deleted from this server now)'
else
  echo '   - environment secret   DEPLOY_SSH_KEY: unchanged (the deploy user already has its key)'
  echo "     (to get a new key: rm $home/.ssh/authorized_keys and run this script again)"
fi
cat <<NEXT

3. Push to main: after CI, the "Deploy" workflow publishes the images and deploys them to $APP_DIR.

4. First administrator, once the first deploy is done:
   cd $APP_DIR && sudo -u $DEPLOY_USER docker compose run --rm --no-deps migrate node dist/create-admin.js --username <username> --name "<name>"
NEXT

# Docker labs — real software, on your own machine

The website teaches with a simulator. These containers let you do the same
things with real tools against real (deliberately broken) software.

**Safety:** every port is bound to `127.0.0.1`, so only your own computer can
reach the boxes. Don't change that, and never deploy these images anywhere.

## Start

```bash
cd docker
docker compose up -d --build
```

Stop and wipe them with `docker compose down`.

## Box 1 — `web-rce` (Module 4: command injection)

Open <http://127.0.0.1:8081>. It's a "ping a host" tool written in Node.
Get the flag in `/app/flag.txt`.

- Start with a normal input: `127.0.0.1`
- Then read `docker/web-rce/server.js` and find the line that makes it exploitable.
- Bonus: rewrite it safely with `execFile` and input validation, rebuild, and prove your payload no longer works.

## Box 2 — `privesc` (Modules 1 and 8: Linux privilege escalation)

```bash
ssh student@127.0.0.1 -p 2222     # password: student
```

Read `/root/flag.txt`. There are **three** independent ways to root.
Find all three — the usual enumeration checklist will reveal them:

```bash
id; sudo -l
find / -perm -4000 -type f 2>/dev/null
ls -la /etc/cron.d; cat /etc/cron.d/*
find / -writable -type f 2>/dev/null | grep -v -e ^/proc -e ^/sys
```

Write-ups for both boxes are intentionally not included; the site's Module 1
and Module 4 walkthroughs cover the same techniques.

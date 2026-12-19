# Security Academy for Engineers

A free, hands-on offensive-security roadmap built **for backend and full-stack engineers**. You already know how systems are built; this teaches you how they break — from Linux basics and recon, through the web and backend bug classes, to privilege escalation, CVE research and the Linux kernel.

**Every lesson ends with a challenge you solve in the page**: a simulated Linux terminal or a simulated browser, no setup, nothing touching a real system. For real tools against real software, there are Docker labs you run on your own machine.

> **Live site:** _add your GitHub Pages URL after the first deploy_

---

## What makes it hands-on

| | |
|---|---|
| **Simulated terminal** | A real-feeling Linux shell in your browser — its own filesystem, users, permissions, `sudo`/SUID rules, and a small network you can `nmap`, `curl` and `ssh` into. Pipes, redirection, globbing, command substitution, tab-completion and history all work. |
| **Simulated browser** | An address bar, **View source**, a **Network** tab with raw requests/responses, a **Cookies** editor and a **Request builder** (like Burp Repeater). SQL-injection labs run against a real SQLite database compiled to WebAssembly, so error messages and `UNION` behave like the real thing. |
| **Capture-the-flag** | Each challenge hides a `FLAG{...}`. Scoring rewards solving before opening hints; full walkthroughs are always available. |
| **Docker labs** | `docker/` holds deliberately vulnerable containers (a Node RCE box, a Linux privesc box), bound to `127.0.0.1` only, for practising with real tooling. |

Progress and points are saved in your browser's local storage. No account, no backend.

## The roadmap

1. **Linux Foundations for Attackers** — the rules, the filesystem, permissions, `find`/`grep`, processes, first privilege escalation *(written)*
2. **Networking and Reconnaissance** — TCP/IP, `nmap`, DNS, HTTP by hand, web enumeration, pivoting *(written)*
3. **Web Vulnerabilities: The OWASP Core** — the web security model, SQLi, XSS, path traversal, CSRF *(written)*
4. **From Web Bug to Shell: Injection and RCE** — command injection, SSRF, SSTI, secrets exposure, post-exploitation *(written)*
5. Authentication, Sessions and Access Control · 6. Server-Side App Security in Depth · 7. Applied Crypto Failures · 8. Linux Privilege Escalation · 9. Operating System Internals · 10. Memory-Corruption & Binary Exploitation · 11. Vulnerability Research (CVEs, N-days, 0-days) · 12. The Linux Kernel as a Target *(outlined; written deepest-first over time)*

The full lesson-and-challenge outline for every module is visible in the app from day one.

## Run it locally

```bash
npm install
npm run dev
```

Build for production with `npm run build`. The lab checker proves every challenge is solvable:

```bash
node tools/check-labs.mjs        # replays each lab's solution through the simulator
```

## Deploy to GitHub Pages

Pushing to `main` triggers `.github/workflows/deploy.yml`, which builds and publishes `dist/`. In the repo's **Settings → Pages**, set the source to **GitHub Actions**. The Vite `base` in `vite.config.js` must match the repo name.

## The rules

Only test systems you own or have written permission to test. Everything here is simulated or runs on your own machine. Bug-bounty programs are fair game **within their published scope**.

## How it's built

Static React + Vite. The simulator lives in `src/lib/` (`machine.js`, `shell.js`, `net.js`); lessons and labs are plain data in `src/data/modules/`. Adding a lesson means adding an object — see `src/data/modules/m01-linux.js` for the format. No telemetry, no third-party calls at runtime.

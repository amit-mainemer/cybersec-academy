/* Module 2: Networking and reconnaissance.
   Same lab format as Module 1 (see m01-linux.js). Every host, port, DNS record
   and web server below is a JavaScript object or handler function inside the
   simulator: no packet ever leaves the page. */

const KALI = (extra = {}) => ({
  host: 'kali',
  user: 'kali',
  ip: '10.10.14.7',
  users: { kali: {} },
  ...extra,
})

const SSH = (v = 'OpenSSH 8.9p1 Ubuntu 3ubuntu0.6') => ({
  service: 'ssh',
  version: v,
  banner: 'SSH-2.0-' + v.replace(/ /g, '_').replace('_Ubuntu_', ' Ubuntu-'),
})

const html = (title, inner) => `<!doctype html><html><head><title>${title}</title></head><body>${inner}</body></html>`

export const m02 = {
  id: 'm02-recon',
  num: 2,
  status: 'ready',
  level: 'Beginner',
  title: 'Networking and Reconnaissance',
  summary: 'TCP/IP from an attacker’s angle, port scanning, DNS, HTTP by hand, and finding what a target exposes before you touch it.',
  intro: `Before anyone exploits anything, they map the target: which machines exist, which ports answer, which names point where, and what the web app tells anyone who asks. This module is that map-making.

You will scan a [[subnet|subnet]], pull a whole [[dns|DNS]] zone, talk [[http|HTTP]] with nothing but [[curl|\`curl\`]], read a web app's JavaScript for routes it never meant to advertise, and finally scan a network you could not reach until you got onto a machine inside it. Every host here is **simulated** in your browser.`,
  lessons: [
    /* ------------------------------------------------------------------ 1 */
    {
      id: 'tcpip',
      title: 'TCP/IP, ports and services for attackers',
      summary: 'The handshake, what a port really is, open vs closed vs filtered, and why the bind address matters.',
      minutes: 15,
      body: `
## A port is just a number on a conversation

Every [[tcp|TCP]] or [[udp|UDP]] conversation is identified by four things: **source IP, source port, destination IP, destination port**. A server program asks the [[kernel|kernel]] to *listen* on a port; clients connect to it. As an attacker, "what ports are open?" really means "which programs on that box are waiting for strangers to talk to them?" Each one is code you can send input to.

## The TCP three-way handshake

\`\`\`
client                          server
  │ ── SYN ───────────────────▶ │   "I'd like to talk, my seq is x"
  │ ◀──────────────── SYN/ACK ── │   "OK, mine is y, I got x"
  │ ── ACK ───────────────────▶ │   "got y", connection established
\`\`\`

How a host answers that first [[syn|SYN]] is how scanners tell port states apart:

| Reply to SYN | Port state | What it means |
|---|---|---|
| SYN/ACK | **open** | A program is listening and accepting connections |
| [[rst\\|RST]] | **closed** | The host is up, nothing listens on that port |
| nothing (or [[icmp\\|ICMP]] unreachable) | **filtered** | A [[firewall\\|firewall]] dropped the packet; you can't tell what's behind it |

A **[[syn-scan|SYN scan]]** (\`nmap -sS\`, needs [[root|root]]) sends SYN, reads the reply and never finishes the [[three-way-handshake|handshake]] ("half-open"). A **[[connect-scan|connect scan]]** (\`-sT\`) completes the handshake with the normal OS socket call. It works without root but is noisier in the target's logs.

## TCP vs UDP

TCP has the handshake, ordering and retransmission. UDP is fire-and-forget: no handshake, so there's no SYN/ACK to look for. A UDP port that doesn't answer may be open (the service ignored your junk packet) or filtered, which is why [[nmap|nmap]] reports \`open|filtered\` and why UDP scans (\`-sU\`) are slow and often skipped. Skipping them is a mistake. [[snmp|SNMP]] (161/udp) with the community string \`public\`, [[dns|DNS]] (53/udp) and old [[tftp|TFTP]] (69/udp) leak a lot.

## Ports worth recognising on sight

| Port | Service | Why an attacker cares |
|---|---|---|
| 21 | [[ftp\\|FTP]] | Anonymous login, [[plaintext\\|cleartext]] creds |
| 22 | [[ssh\\|SSH]] | Password guessing, reused keys; the [[banner\\|banner]] shows the OS version |
| 25 | [[smtp\\|SMTP]] | [[user-enumeration\\|User enumeration]] (\`VRFY\`), open relays |
| 53 | DNS | [[zone-transfer\\|Zone transfers]] (TCP 53), internal names |
| 80 / 443 | [[http\\|HTTP]] / [[https\\|HTTPS]] | The web app: usually the biggest [[attack-surface\\|attack surface]] |
| 139 / 445 | [[smb\\|SMB]] | File shares, null sessions, a long history of remote bugs |
| 3306 / 5432 | MySQL / PostgreSQL | Databases that should never face the internet |
| 3389 | [[rdp\\|RDP]] | Remote desktop: brute force, old remote bugs |
| 6379 | [[redis\\|Redis]] | Often no auth at all; can be abused to write files |
| 8080 / 8443 | Alt HTTP | Admin panels, [[jenkins\\|Jenkins]], Tomcat manager, dev servers |
| 9200 | [[elasticsearch\\|Elasticsearch]] | Unauthenticated data dumps |
| 2375 | [[docker\\|Docker API]] | Unauthenticated means root on the host |
| 27017 | [[mongodb\\|MongoDB]] | Historically no auth by default |

Port numbers are a convention, not a rule. Anything can listen anywhere, which is why you confirm the service with a banner or \`-sV\` instead of trusting the number.

## 0.0.0.0 vs 127.0.0.1: the bind address

When a server listens, it picks an [[bind-address|address to listen on]]:

\`\`\`
0.0.0.0:6379     # every interface, reachable from the network
127.0.0.1:6379   # loopback only, reachable from this machine only
\`\`\`

You've probably shipped this bug without noticing: a dev server or a Docker port mapping like \`-p 6379:6379\` binds to \`0.0.0.0\` by default, and your "local" Redis is now on the network. The reverse is also true: a service bound to \`127.0.0.1\` is invisible to an outside scan but reachable once you have a shell on that box, which is why \`ss -tlnp\` is one of the first commands after a [[foothold|foothold]] (Module 1).

## Defense

- Bind to \`127.0.0.1\` unless the service really needs the network; in Docker use \`-p 127.0.0.1:6379:6379\`.
- [[deny-by-default|Default-deny]] firewalls: return nothing (filtered) rather than RST for ports you don't serve.
- Know your own exposure: scan your public ranges on a schedule and diff the results.
`,
      challenge: {
        type: 'quiz',
        title: 'Check: reading the network',
        brief: 'Get every answer right to complete the lesson.',
        questions: [
          {
            q: 'You send a SYN to port 8080 and get a RST back. What state is the port in?',
            options: ['Open', 'Closed', 'Filtered', 'Open|filtered'],
            answer: 1,
            why: 'A RST means the host is up and actively refused: nothing is listening. Open would answer SYN/ACK; filtered would answer nothing at all.',
          },
          {
            q: 'nmap reports port 445 as "filtered". What do you actually know?',
            options: ['SMB is running', 'Nothing listens there', 'Something (usually a firewall) dropped the probe, so the real state is unknown', 'The host is down'],
            answer: 2,
            why: 'Filtered means no useful reply came back. A firewall is in the way; the service behind it may or may not exist.',
          },
          {
            q: 'A developer runs Redis with `bind 0.0.0.0` on a cloud VM with no firewall. Why is that a problem?',
            options: ['It only accepts IPv6', 'Anyone on the internet who can reach the VM can talk to Redis, which often has no password', 'Redis will refuse local connections', 'It is not a problem; 0.0.0.0 means "nowhere"'],
            answer: 1,
            why: '0.0.0.0 means "all interfaces". Exposed, unauthenticated Redis is one of the most common real findings and can lead to code execution.',
          },
          {
            q: 'Why are UDP scans slower and less certain than TCP scans?',
            options: ['UDP uses bigger packets', 'There is no handshake, so a silent port could be open or filtered and the scanner must wait and retry', 'UDP ports only go up to 1024', 'Firewalls never filter UDP'],
            answer: 1,
            why: 'With no SYN/ACK equivalent, many open UDP services simply ignore an empty probe. nmap has to time out and retransmit, and still often reports open|filtered.',
          },
          {
            q: 'A port scan shows 2222/tcp open. What should you conclude?',
            options: ['It is definitely SSH', 'It is definitely nothing important', 'Something listens there; confirm what it is with a banner grab or -sV', 'The scan is wrong; 2222 is not a real port'],
            answer: 2,
            why: 'Port numbers are only conventions. SSH on 2222 is common, but anything can listen anywhere. Confirm the service before you rely on it.',
          },
        ],
      },
    },

    /* ------------------------------------------------------------------ 2 */
    {
      id: 'nmap',
      title: 'Port scanning with nmap',
      summary: 'Sweeping a subnet, version detection, all-ports scans, and grabbing banners by hand.',
      minutes: 20,
      body: `
## The workhorse

[[nmap|\`nmap\`]] sends probes and interprets the replies. A typical first pass:

\`\`\`
nmap 10.10.10.0/24              # which hosts are up, common ports on each
nmap -sV 10.10.10.23            # ask each open port what software it is
nmap -p- 10.10.10.23            # every port, 1-65535
nmap -p 22,80,8080 10.10.10.23  # only these ports
nmap -sV -sC -p- -oA full 10.10.10.23   # versions + default scripts, save all formats
\`\`\`

| Flag | Meaning |
|---|---|
| \`-sV\` | Version detection: sends service-specific probes and matches the replies |
| \`-sC\` | Run the default [[nse\\|NSE]] scripts (safe, informative checks) |
| \`-p-\` | All 65,535 [[tcp\\|TCP]] ports |
| \`-p 1-1000\` / \`-p 80,443\` | A range or a list |
| \`-Pn\` | Skip host discovery; treat the host as up (for hosts that drop ping) |
| \`-sU\` | [[udp\\|UDP]] scan |
| \`-T4\` | Faster timing |
| \`--open\` | Only show open ports |
| \`-oA name\` | Save normal, grepable and XML output |

## Why the default scan misses things

Without \`-p\`, nmap scans the **top 1,000 ports** by how often they're seen open on the internet. That covers [[ssh|SSH]], [[http|HTTP]], [[smb|SMB]] and the usual databases. It does **not** cover port 31337, 50000, or the random high port someone picked for a debug console. Developers and admins put "temporary" things on unusual ports precisely because they think nobody will look.

So the standard workflow is two-phase:

1. A fast default scan to get a picture quickly.
2. A \`-p-\` scan of every interesting host, then \`-sV -sC\` on only the ports it found.

On a real network \`-p-\` against a /24 is slow; tools like **[[masscan|masscan]]** and **RustScan** exist to find open ports fast and then hand them to nmap for version detection.

## Sweeping a subnet

\`10.10.10.0/24\` is [[cidr|CIDR]] notation for 10.10.10.0 to 10.10.10.255. nmap first checks which hosts are alive (ping, plus TCP probes to 80/443), then port-scans the live ones. If a host is up but drops ping, it looks dead; \`-Pn\` fixes that.

## Banner grabbing with nc

Many services announce themselves the moment you connect. [[netcat|\`nc\`]] (netcat) opens a raw TCP connection and shows whatever comes back:

\`\`\`
nc 10.10.10.5 22
SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.6
\`\`\`

That one line tells you the software, its version and the distro. Match the version against known [[cve|CVEs]]. For an unknown service on an unknown port, connecting by hand is often the fastest way to learn what it is. \`-sV\` does the same thing automatically, plus sending probes for services that wait for the client to speak first.

## What you write down

For every host: IP, hostname, each open port, the service and version. That table is the input to everything that follows. Sort it by "most likely to be custom or forgotten" first. A home-grown service on a high port is usually far more interesting than a patched nginx.

## Defense

- Inventory: you can't protect ports you don't know about. Scan your own ranges with \`-p-\`, not just the defaults.
- Debug consoles, profilers and admin APIs should never listen on a routable interface in production, whatever port they use.
- Hide version [[banner|banners]] where you can (\`ServerTokens Prod\`, \`server_tokens off\`), but treat that as noise reduction, not a fix.
- Alert on scans: one source touching hundreds of ports in seconds is a loud, easy signal.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: the port nobody scans',
        brief: `You're on your attack box (**kali**). The client's scope is the subnet **10.10.10.0/24**. Someone on their build team left a service running that "nobody will ever find". Find every host, find every open port (*every* one), and get the flag from the forgotten service.`,
        flag: 'FLAG{high_ports_hide_nothing}',
        hints: [
          'Start with `nmap 10.10.10.0/24` to see which hosts are up. Then ask yourself what a default scan does *not* cover.',
          'A default scan only checks common ports. Scan all 65,535 with `-p-` on the subnet or on each host.',
          '`nmap -p- 10.10.10.0/24` shows an extra port on build01 (10.10.10.23). Connect to it with `nc 10.10.10.23 31337` and read the banner.',
        ],
        solution: `
\`\`\`
nmap 10.10.10.0/24           # 3 hosts, nothing unusual on common ports
nmap -p- 10.10.10.0/24       # build01 also has 31337/tcp open
nmap -sV -p 31337 10.10.10.23
nc 10.10.10.23 31337         # the debug console prints its banner, with the flag
\`\`\`
The default scan only covers the most common ports. A full \`-p-\` scan is the only way to be sure.`,
        scenario: {
          motd: 'kali attack box. Scope: 10.10.10.0/24 (see ~/scope.txt). Type "help" for commands.\n',
          machine: KALI({
            fs: {
              '/home/kali/scope.txt': 'Engagement: Initrode build network\nIn scope: 10.10.10.0/24\nOut of scope: everything else\nRules: no denial of service\n',
            },
          }),
          hosts: {
            '10.10.10.5': {
              names: ['web01'],
              ports: {
                22: SSH(),
                80: {
                  service: 'http', version: 'nginx 1.24.0',
                  http: () => html('Initrode', '<h1>Initrode internal wiki</h1><p>Moved to Confluence. Nothing to see here.</p>'),
                },
              },
            },
            '10.10.10.12': {
              names: ['files01'],
              ports: {
                21: { service: 'ftp', version: 'vsftpd 3.0.5', banner: '220 (vsFTPd 3.0.5)' },
                22: SSH(),
                445: { service: 'microsoft-ds', version: 'Samba smbd 4.15.13-Ubuntu' },
              },
            },
            '10.10.10.23': {
              names: ['build01'],
              ports: {
                22: SSH(),
                8080: {
                  service: 'http-proxy', version: 'Jetty 10.0.18 (Jenkins 2.426.3)',
                  http: () => ({ status: 403, body: html('Jenkins', '<h1>Authentication required</h1><p>Jenkins 2.426.3</p>') }),
                },
                31337: {
                  service: 'Elite', version: 'initrode-debugd 0.3 (auth disabled)', hidden: true,
                  banner: 'initrode-debugd v0.3 on build01\n*** DEBUG=1: authentication disabled ***\nbuild secret: FLAG{high_ports_hide_nothing}\n> ',
                },
              },
            },
          },
        },
        test: { shell: ['nmap -p- 10.10.10.0/24', 'nc 10.10.10.23 31337'] },
      },
    },

    /* ------------------------------------------------------------------ 3 */
    {
      id: 'dns',
      title: 'DNS reconnaissance',
      summary: 'Record types, dig, what TXT records give away, finding subdomains, and zone transfers.',
      minutes: 20,
      body: `
## DNS is a public map

Every name an organisation puts in public [[dns|DNS]] is something it is telling the world exists. [[recon|Recon]] starts here because DNS is public by design, and asking it questions looks the same as normal traffic.

| Record | Maps | What it leaks |
|---|---|---|
| \`A\` / \`AAAA\` | name → IPv4 / IPv6 | Hosting providers, IP ranges to scan |
| \`CNAME\` | name → another name | Third-party services (\`shop → shops.myshopify.com\`) |
| \`MX\` | domain → mail servers | Email provider (Google, Microsoft, on-prem) |
| \`NS\` | domain → its [[nameserver\\|nameservers]] | Who runs DNS, and which servers to query directly |
| \`TXT\` | name → free text | [[spf\\|SPF]], [[dkim\\|DKIM]], and *verification tokens for every SaaS they use* |
| \`SOA\` | the zone's admin record | Primary nameserver, admin contact |

## dig

\`\`\`
dig example.lab               # A record (default)
dig example.lab MX
dig example.lab TXT
dig example.lab NS
dig @ns1.example.lab example.lab A    # ask one specific server
dig +short example.lab        # just the answers
\`\`\`

\`ANY\` queries used to return everything; most servers now refuse or minimise them (RFC 8482), so ask for each type.

## What TXT records give away

A typical company's [[txt-record|TXT records]] read like a vendor list: \`google-site-verification\`, \`MS=ms…\` (Microsoft 365), \`atlassian-domain-verification\`, \`docusign=…\`, \`stripe-verification\`. Each one tells you a service to look at, often with its own login page and its own [[subdomain|subdomain]]. SPF records (\`v=spf1 ip4:… include:…\`) list the IP ranges and providers allowed to send mail for the domain. Admins also leave plain notes in TXT records more often than you'd think.

## Finding subdomains

Subdomains are where forgotten things live: \`staging\`, \`dev\`, \`old\`, \`jenkins\`, \`vpn\`. Ways to find them:

- **[[certificate-transparency|Certificate Transparency]] logs.** Every publicly trusted [[tls|TLS]] certificate is logged. Search crt.sh for \`%.example.com\` and you get every name anyone has bought a cert for. It's passive: the target never sees you.
- **Passive aggregators.** [[subfinder|subfinder]] and amass pull from dozens of sources.
- **Brute force.** Try a [[wordlist|wordlist]] (\`dev\`, \`staging\`, \`api\`, …) and see what resolves, with tools like gobuster dns or puredns.
- **[[zone-transfer|Zone transfers]]**, when someone has misconfigured them (below).

## Zone transfers (AXFR)

A domain usually has a **primary** nameserver and one or more **secondaries** that copy the whole zone from it. That copy is a zone transfer (\`AXFR\`, over [[tcp|TCP]] 53). It's meant only for the secondaries, but if a server allows it to *anyone*, you get every record in the zone in one request: internal names, staging hosts, everything.

\`\`\`
dig example.lab NS                       # which servers are authoritative?
dig axfr @ns1.example.lab example.lab    # try each one
dig axfr @ns2.example.lab example.lab
\`\`\`

Try **every** nameserver. The primary is often locked down while a secondary, set up years later by someone else, isn't.

## Virtual hosts

[[virtual-host|One IP often serves many sites]]. The web server picks the site from the **[[host-header|Host]]** header, so \`curl http://10.0.0.5/\` and \`curl http://staging.example.lab/\` can return completely different pages even though they hit the same IP. Always request a discovered name *by name*.

## Defense

- Restrict AXFR to your secondaries' IPs (\`allow-transfer\`) and use [[tsig|TSIG]] keys; test **every** nameserver.
- Don't publish internal-only names in public DNS; use [[split-horizon-dns|split-horizon DNS]].
- Remove dangling records. A [[cname|CNAME]] pointing at a deleted cloud resource can be claimed by someone else ([[subdomain-takeover|subdomain takeover]]).
- Assume CT logs make every certificate name public.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: the secondary that says too much',
        brief: `Target: the domain **globex.lab**. Their public website is boring. Map their DNS, find a host they didn't mean to publish, and get the flag from it.`,
        flag: 'FLAG{axfr_hands_you_the_map}',
        hints: [
          'Look at each record type for `globex.lab`: `A`, `MX`, `TXT`, `NS`. Which servers are authoritative for the zone?',
          'Ask each nameserver for a full zone transfer: `dig axfr @SERVER globex.lab`. One refuses; the other doesn\'t.',
          '`dig axfr @ns2.globex.lab globex.lab` lists `staging-admin.globex.lab`. Fetch it **by name**: `curl http://staging-admin.globex.lab/`.',
        ],
        solution: `
\`\`\`
dig globex.lab TXT                         # vendor tokens and a note about the secondary
dig globex.lab NS                          # ns1 and ns2
dig axfr @ns1.globex.lab globex.lab        # Transfer failed
dig axfr @ns2.globex.lab globex.lab        # full zone, including staging-admin
curl http://staging-admin.globex.lab/
\`\`\`
The primary refuses transfers, but the secondary allows them to anyone. The staging admin host is name-based: by IP you only get the default page.`,
        scenario: {
          motd: 'kali attack box. Target domain: globex.lab\n',
          machine: KALI(),
          dns: (() => {
            const zone = {
              A: ['10.10.20.10'],
              NS: ['ns1.globex.lab', 'ns2.globex.lab'],
              MX: ['10 mail.globex.lab'],
              TXT: [
                '"v=spf1 ip4:10.10.20.0/24 include:_spf.google.com ~all"',
                '"google-site-verification=Zx81kQe0pLw3"',
                '"atlassian-domain-verification=Hq7aV2nP"',
                '"ops: ns2 is the new secondary, migrated from old DC 2019"',
              ],
              axfrServer: 'ns2.globex.lab',
              AXFR: [
                'globex.lab.\t\t3600\tIN\tSOA\tns1.globex.lab. hostmaster.globex.lab. 2024061201 7200 3600 1209600 3600',
                'globex.lab.\t\t3600\tIN\tNS\tns1.globex.lab.',
                'globex.lab.\t\t3600\tIN\tNS\tns2.globex.lab.',
                'globex.lab.\t\t3600\tIN\tMX\t10 mail.globex.lab.',
                'globex.lab.\t\t3600\tIN\tA\t10.10.20.10',
                'www.globex.lab.\t\t3600\tIN\tA\t10.10.20.10',
                'mail.globex.lab.\t3600\tIN\tA\t10.10.20.25',
                'ns1.globex.lab.\t\t3600\tIN\tA\t10.10.20.53',
                'ns2.globex.lab.\t\t3600\tIN\tA\t10.10.20.54',
                'vpn.globex.lab.\t\t3600\tIN\tA\t10.10.20.30',
                'staging-admin.globex.lab. 3600\tIN\tA\t10.10.20.77',
                'staging-admin.globex.lab. 3600\tIN\tTXT\t"temporary admin UI - remove after Q3 migration"',
                'globex.lab.\t\t3600\tIN\tSOA\tns1.globex.lab. hostmaster.globex.lab. 2024061201 7200 3600 1209600 3600',
                ';; XFR size: 13 records (messages 1, bytes 612)',
              ],
            }
            return { 'globex.lab': zone, 'globex.lab.': zone }
          })(),
          hosts: {
            '10.10.20.10': {
              names: ['globex.lab', 'www.globex.lab'],
              ports: {
                80: { service: 'http', version: 'nginx 1.24.0', http: () => html('Globex', '<h1>Globex Corporation</h1><p>Shaping tomorrow, today.</p>') },
                443: { service: 'https', version: 'nginx 1.24.0' },
              },
            },
            '10.10.20.25': { names: ['mail.globex.lab'], ports: { 25: { service: 'smtp', version: 'Postfix smtpd', banner: '220 mail.globex.lab ESMTP Postfix' } } },
            '10.10.20.30': { names: ['vpn.globex.lab'], ports: { 443: { service: 'https', version: 'OpenVPN Access Server' } } },
            '10.10.20.53': { names: ['ns1.globex.lab'], ports: { 53: { service: 'domain', version: 'ISC BIND 9.18.24' } } },
            '10.10.20.54': { names: ['ns2.globex.lab'], ports: { 53: { service: 'domain', version: 'ISC BIND 9.11.4' } } },
            '10.10.20.77': {
              names: ['staging-admin.globex.lab'],
              ports: {
                80: {
                  service: 'http', version: 'nginx 1.18.0',
                  http: (req) => {
                    const host = (req.headers.host || req.host || '').split(':')[0]
                    if (host !== 'staging-admin.globex.lab') return html('Welcome to nginx!', '<h1>Welcome to nginx!</h1><p>If you see this page, the nginx web server is successfully installed.</p>')
                    return html('Globex staging admin', '<h1>Globex staging admin</h1><p>Environment: staging (DO NOT EXPOSE)</p><p>Deploy token: FLAG{axfr_hands_you_the_map}</p>')
                  },
                },
              },
            },
          },
        },
        test: { shell: ['dig globex.lab NS', 'dig axfr @ns2.globex.lab globex.lab', 'curl http://staging-admin.globex.lab/'] },
      },
    },

    /* ------------------------------------------------------------------ 4 */
    {
      id: 'http-by-hand',
      title: 'HTTP by hand with curl',
      summary: 'Requests, headers, methods and status codes, robots.txt, and why trusting client headers is a bug.',
      minutes: 20,
      body: `
## HTTP is just text

A request is a method, a path, headers and an optional body:

\`\`\`
POST /login HTTP/1.1
Host: portal.example.lab
Content-Type: application/x-www-form-urlencoded
Cookie: session=abc123

user=alice&pass=hunter2
\`\`\`

Your browser builds these for you and hides most of it. An attacker builds them by hand, because the server has to cope with **any** request, not just the ones your frontend sends.

## curl, the flags you'll use daily

| Command | Does |
|---|---|
| \`curl URL\` | GET, print the body |
| \`curl -i URL\` | Include response headers |
| \`curl -I URL\` | Headers only (HEAD request) |
| \`curl -v URL\` | Show the full request and response |
| \`curl -X PUT URL\` | Use a different method |
| \`curl -H 'Name: value' URL\` | Add or override a header |
| \`curl -d 'a=1&b=2' URL\` | POST form data |
| \`curl --json '{"a":1}' URL\` | POST JSON |
| \`curl -b 'session=abc' URL\` | Send a [[cookie\\|cookie]] |
| \`curl -L URL\` | Follow redirects |

## Status codes tell you about the code path

| Code | Meaning | [[recon\\|Recon]] value |
|---|---|---|
| 200 | OK | It exists and you got it |
| 301 / 302 | Redirect | Often "log in first"; read the \`Location\` |
| 401 | Unauthorized | Needs credentials; read the \`WWW-Authenticate\` header |
| 403 | Forbidden | **It exists**, something is blocking you. Find out what |
| 404 | Not found | Probably nothing (or a deliberate disguise) |
| 405 | Method not allowed | The path exists; try other methods |
| 500 | Server error | Your input reached code that broke. Very interesting |

A 403 is not a dead end. It tells you the resource exists and that some rule decided against you. Your job is to work out what that rule checks.

## Response headers leak the stack

\`\`\`
curl -I http://portal.example.lab/
Server: nginx/1.18.0
X-Powered-By: Express
Via: 1.1 lb01
\`\`\`

Web server, framework and a [[load-balancer|load balancer]] in front, all from three lines.

## robots.txt

[[robots-txt|\`/robots.txt\`]] asks search engines not to index certain paths. It's a request, not access control, and it often lists exactly the paths the owner thinks are sensitive. Always read it. \`/sitemap.xml\` and \`/.well-known/security.txt\` are worth a look too.

## Verb tampering

Access rules are sometimes [[verb-tampering|written per method]]: "block GET /admin". Try the same path with \`POST\`, \`PUT\`, \`PATCH\`, \`DELETE\`, \`OPTIONS\` or \`HEAD\`. Frameworks that route HEAD to the GET handler while the auth middleware only checks GET have caused real bypasses.

## Trusting client-supplied headers

When an app sits behind a [[reverse-proxy|reverse proxy]], it no longer sees the client's IP; it sees the proxy's. So proxies add a header:

\`\`\`
X-Forwarded-For: 203.0.113.9
\`\`\`

The bug is when the app reads that header and **believes** it, for "allow only [[loopback|localhost]]", [[rate-limiting|rate limiting]] or audit logs. The header is just text the client can send:

\`\`\`
curl -H 'X-Forwarded-For: 127.0.0.1' http://target/internal/
\`\`\`

If the proxy *appends* to an existing header instead of replacing it, and the app takes the **first** value, the attacker's value wins. The same applies to \`X-Real-IP\`, \`X-Original-URL\`, \`X-Forwarded-Host\` and friends.

## Defense

- Only trust forwarding headers from your own proxies: configure the trusted proxy list (\`app.set('trust proxy', ...)\` in Express, \`ForwardedHeadersOptions.KnownProxies\` in ASP.NET, \`real_ip_from\` in nginx) and take the right-most untrusted address, not the first.
- Better still, don't use source IP as [[authentication|authentication]]. Internal endpoints should require real auth.
- [[deny-by-default|Deny by default]] for every method; test HEAD and OPTIONS.
- Don't list secret paths in robots.txt; protect them.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: localhost, says who?',
        brief: `Target: **http://portal.initech.lab/** is a customer portal behind a load balancer. Find a path they'd rather keep out of search engines, then get past the rule protecting it.`,
        flag: 'FLAG{headers_are_user_input}',
        hints: [
          'Search engines are told what *not* to index. Where? Also look at the response headers with `curl -I`: what sits in front of the app?',
          '`/robots.txt` lists `/internal/status`. Request it and read the 403 carefully: what is the server checking, and how does an app behind a proxy learn the client IP?',
          'The app trusts `X-Forwarded-For`. `curl -H \'X-Forwarded-For: 127.0.0.1\' http://portal.initech.lab/internal/status`',
        ],
        solution: `
\`\`\`
curl -I http://portal.initech.lab/                 # Via: 1.1 lb01 means there is a proxy
curl http://portal.initech.lab/robots.txt          # Disallow: /internal/status
curl -i http://portal.initech.lab/internal/status  # 403: only from localhost, client=10.10.14.7
curl -H 'X-Forwarded-For: 127.0.0.1' http://portal.initech.lab/internal/status
\`\`\`
The app reads the client IP from \`X-Forwarded-For\`, which you control. The fix is to trust that header only when it was set by your own proxy.`,
        scenario: {
          motd: 'kali attack box. Target: http://portal.initech.lab/\n',
          machine: KALI(),
          hosts: {
            '10.10.30.15': {
              names: ['portal.initech.lab'],
              ports: {
                22: SSH(),
                80: {
                  service: 'http', version: 'nginx 1.18.0',
                  http: (req) => {
                    const hdr = { 'x-powered-by': 'Express', via: '1.1 lb01' }
                    const clientIp = () => {
                      const xff = req.headers['x-forwarded-for']
                      if (xff) return xff.split(',')[0].trim()
                      if (req.headers['x-real-ip']) return req.headers['x-real-ip'].trim()
                      return req.from === 'learner' ? '10.10.14.7' : req.from
                    }
                    if (req.path === '/robots.txt') return { headers: { ...hdr, 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /cart/\nDisallow: /internal/status\n' }
                    if (req.path === '/') return { headers: hdr, body: html('Initech customer portal', '<h1>Initech customer portal</h1><p><a href="/login">Log in</a> to view your orders.</p>') }
                    if (req.path === '/login') return { headers: hdr, body: html('Log in', '<form method="post" action="/login"><input name="user"><input name="pass" type="password"><button>Log in</button></form>') }
                    if (req.path.startsWith('/cart')) return { headers: hdr, redirect: '/login' }
                    if (req.path === '/internal/status' || req.path === '/internal/status/') {
                      const ip = clientIp()
                      if (!['127.0.0.1', '::1', 'localhost'].includes(ip)) {
                        return { status: 403, headers: hdr, body: { error: 'forbidden', detail: 'internal status is only available from localhost', client: ip } }
                      }
                      return { headers: hdr, body: { service: 'portal', status: 'ok', db: 'up', queue_depth: 3, maintenance_token: 'FLAG{headers_are_user_input}' } }
                    }
                    return { status: 404, headers: hdr, body: html('404', '<h1>Cannot GET ' + req.path.replace(/[<>&"]/g, '') + '</h1>') }
                  },
                },
              },
            },
          },
        },
        test: { shell: ['curl http://portal.initech.lab/robots.txt', "curl -H 'X-Forwarded-For: 127.0.0.1' http://portal.initech.lab/internal/status"] },
      },
    },

    /* ------------------------------------------------------------------ 5 */
    {
      id: 'web-enum',
      title: 'Enumerating a web app from the browser',
      summary: 'View source, comments, JavaScript bundles, exposed files and API docs: what the app hands to every visitor.',
      minutes: 20,
      body: `
## Everything the browser gets, you get

A [[spa|single-page app]] ships its whole frontend to every visitor: every route, every API call, every feature flag, including the admin screens a normal user never sees. [[minification|Minification]] makes it ugly, not secret. Before you send a single malicious request, read what the app gave you for free.

## View source and HTML comments

\`\`\`html
<!-- TODO: remove debug panel before launch -->
<!-- API v2 docs: /api/v1/docs -->
<script src="/static/js/main.4f9c2a.js"></script>
\`\`\`

Comments survive into production all the time. Look for TODOs, old links, environment names, developer names, and every \`<script src>\` and \`<link>\`: those are the files to read next.

## JavaScript bundles

Open each script the page loads and search it for:

| Search for | Finds |
|---|---|
| \`/api/\`, \`fetch(\`, \`axios\` | API routes, including ones the UI never calls |
| \`key\`, \`token\`, \`secret\`, \`Bearer\` | Hardcoded credentials |
| \`admin\`, \`internal\`, \`debug\` | Hidden features |
| \`.amazonaws.com\`, \`firebaseio\` | Cloud resources |
| \`sourceMappingURL\` | A \`.map\` file that may give you the original source with comments |

Some keys are meant to be public: a Stripe **publishable** key (\`pk_live_…\`), a Google Maps browser key, a Firebase web config. Those are fine as long as they are restricted on the server side. A **secret** key (\`sk_live_…\`), an AWS secret, or an internal [[api-key|API key]] in a bundle is a critical finding: anyone who loads the page has it.

## The Network tab

Watch what the page actually requests as it loads and as you click. You'll see the real API shape: paths, parameters, headers, auth tokens. Then replay and edit those requests yourself ([[burp|Burp]] Repeater, or the **Request builder** in this lab's browser).

## Files that shouldn't be served

| Path | If it's there |
|---|---|
| \`/.git/HEAD\`, \`/.git/config\` | The whole repo can often be rebuilt ([[git-dumper\\|git-dumper]]), history and secrets included |
| [[dotenv\\|\`/.env\`]] | Database URLs, API keys, [[signing-secret\\|signing secrets]] |
| \`/swagger.json\`, \`/openapi.json\`, \`/api-docs\`, \`/api/v1/docs\` | A full map of the API |
| \`/graphql\` | [[introspection\\|Introspection]] may list every query and mutation |
| [[actuator\\|\`/actuator\`]], \`/server-status\`, \`/debug\` | Framework internals, [[environment-variable\\|env vars]], heap dumps |
| \`/backup.zip\`, \`/db.sql\`, \`*.bak\` | Exactly what it sounds like |

At scale this is automated with a [[wordlist|wordlist]] and a [[content-discovery|content-discovery]] tool ([[ffuf|ffuf]], gobuster, feroxbuster) using lists like [[seclists|SecLists]].

## Docs are not the full list

Public API docs list what the team *meant* to expose. The [[js-bundle|frontend bundle]] lists what it *calls*. The gap between the two (internal, legacy and debug routes) is where the bugs are.

## Defense

- Treat everything shipped to the browser as public. No secret keys in frontend code or build-time env vars (\`VITE_\`, \`NEXT_PUBLIC_\`, \`REACT_APP_\` are all public by definition).
- Don't serve [[source-map|source maps]] publicly in production, or upload them only to your error tracker.
- Block [[dotfile|dotfiles]] at the web server (\`location ~ /\\. { deny all; }\`) and deploy build artefacts, not the repo.
- Every endpoint enforces auth on the server. "The UI doesn't link to it" is not access control.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: what the bundle knows',
        brief: `This is **Northwind Market**, an online shop. Their public API docs look tidy. Use the browser's **View source**, **Network** and **Request builder** tabs to find an API endpoint that isn't documented, and get the flag from it.`,
        flag: 'FLAG{bundles_ship_your_secrets}',
        hints: [
          'Open **View source**. Which script files does the page load? Read the comments too.',
          'Type the script\'s URL into the address bar to read it: `http://app.northwind.lab/static/js/main.4f9c2a.js`. Look for API paths and anything that looks like a key.',
          'The bundle calls `/api/v1/internal/admin-stats` with an `X-Api-Key` header. In **Request builder**, send a GET to that URL with the header line `X-Api-Key: nw_int_7f3b9c2e51a4`.',
        ],
        solution: `
1. **View source** on the home page: a comment points to \`/api/v1/docs\`, and the page loads \`/static/js/main.4f9c2a.js\`.
2. The docs list only \`/api/v1/products\` and \`/api/v1/me\`.
3. Open \`http://app.northwind.lab/static/js/main.4f9c2a.js\`. It defines an \`adminStats\` route, \`/api/v1/internal/admin-stats\`, and a hardcoded \`INTERNAL_KEY\`.
4. Requesting it without a key returns 401 \`missing X-Api-Key\`.
5. **Request builder**: GET \`http://app.northwind.lab/api/v1/internal/admin-stats\` with the header \`X-Api-Key: nw_int_7f3b9c2e51a4\` returns the flag.

Anything in a JavaScript bundle is public, keys included.`,
        scenario: {
          startUrl: 'http://app.northwind.lab/',
          hosts: {
            '10.10.50.20': {
              names: ['app.northwind.lab'],
              ports: {
                80: {
                  service: 'http', version: 'nginx 1.24.0',
                  http: (req) => {
                    const KEY = 'nw_int_7f3b9c2e51a4'
                    const p = req.path
                    if (p === '/' || p === '/index.html') {
                      return html('Northwind Market', [
                        '<!-- build 2024.06.12 / env=production -->',
                        '<!-- API docs for partners: /api/v1/docs -->',
                        '<h1>Northwind Market</h1>',
                        '<p>Fresh deals every day.</p>',
                        '<ul id="products"><li>Loading products…</li></ul>',
                        '<script src="/static/js/main.4f9c2a.js"></script>',
                        '<script>fetch("/api/v1/products").then(function(r){return r.json()}).then(function(d){document.getElementById("products").innerHTML=d.products.map(function(x){return "<li>"+x.name+": $"+x.price+"</li>"}).join("")})</script>',
                      ].join('\n'))
                    }
                    if (p === '/static/js/main.4f9c2a.js') {
                      return {
                        headers: { 'content-type': 'application/javascript' },
                        body: [
                          '/*! northwind-web v3.8.1 | (c) Northwind */',
                          '"use strict";(function(){',
                          'var API={products:"/api/v1/products",me:"/api/v1/me",',
                          '/* internal dashboard, not in partner docs */',
                          'adminStats:"/api/v1/internal/admin-stats"};',
                          'var INTERNAL_KEY="' + KEY + '";',
                          'function get(u,h){return fetch(u,{headers:h||{}}).then(function(r){return r.json()})}',
                          'window.nw={loadProducts:function(){return get(API.products)},',
                          'loadMe:function(){return get(API.me)},',
                          'loadAdminStats:function(){return get(API.adminStats,{"X-Api-Key":INTERNAL_KEY})}};',
                          '})();',
                          '//# sourceMappingURL=main.4f9c2a.js.map',
                        ].join('\n'),
                      }
                    }
                    if (p === '/static/js/main.4f9c2a.js.map') return { status: 404, body: html('404', '<h1>404 Not Found</h1>') }
                    if (p === '/api/v1/docs') {
                      return { body: { openapi: '3.0.0', info: { title: 'Northwind partner API', version: '1.0' }, paths: { '/api/v1/products': { get: { summary: 'List products' } }, '/api/v1/me': { get: { summary: 'Current user (requires session)' } } } } }
                    }
                    if (p === '/api/v1/products') return { body: { products: [{ id: 1, name: 'Espresso beans 1kg', price: 24 }, { id: 2, name: 'Pour-over kettle', price: 39 }, { id: 3, name: 'Ceramic mug', price: 12 }] } }
                    if (p === '/api/v1/me') return { status: 401, body: { error: 'not logged in' } }
                    if (p === '/api/v1/internal/admin-stats') {
                      const k = req.headers['x-api-key']
                      if (!k) return { status: 401, body: { error: 'missing X-Api-Key' } }
                      if (k !== KEY) return { status: 403, body: { error: 'invalid key' } }
                      return { body: { orders_today: 1284, revenue_today: 30211.5, open_tickets: 17, flag: 'FLAG{bundles_ship_your_secrets}' } }
                    }
                    if (p === '/robots.txt') return { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nAllow: /\n' }
                    return { status: 404, body: html('404', '<h1>404 Not Found</h1>') }
                  },
                },
              },
            },
          },
        },
        test: {
          http: [
            { url: 'http://app.northwind.lab/' },
            { url: 'http://app.northwind.lab/static/js/main.4f9c2a.js' },
            { url: 'http://app.northwind.lab/api/v1/internal/admin-stats', headers: { 'X-Api-Key': 'nw_int_7f3b9c2e51a4' } },
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 6 */
    {
      id: 'pivoting',
      title: 'Post-foothold recon and pivoting',
      summary: 'Once you are on one machine, map the networks it can reach that you could not.',
      minutes: 25,
      body: `
## The perimeter is one layer

Most networks look like this:

\`\`\`
internet ──▶ [ DMZ: web, VPN, mail ] ──▶ [ internal: DBs, admin tools, file shares ]
             reachable from outside        reachable only from inside
\`\`\`

From the outside you can only see the [[dmz|DMZ]]. But DMZ machines have to talk to something internal: a database, an API, a monitoring server. Once you have a shell on one of them, **you are inside**, and everything it can reach, you can reach. Using a compromised host as a stepping stone is **[[pivoting|pivoting]]**.

Internal services are often the weakest part of a network, because they were built on the assumption that "only trusted machines can reach this": no auth, old versions, default credentials.

## Situational awareness: the first five minutes

\`\`\`
ip a                  # interfaces: a second NIC means a second network
ip route              # which networks this box knows how to reach
cat /etc/hosts        # hand-written names for internal machines
arp -a                # neighbours this box has talked to recently
ss -tlnp              # what listens locally (including 127.0.0.1-only)
cat ~/.ssh/known_hosts ~/.ssh/config   # where this user SSHes to
grep -ri "host\\|url" /etc /opt /var/www 2>/dev/null   # configs that name internal services
\`\`\`

A host with two interfaces, say \`10.10.40.10\` on one side and \`172.16.10.5\` on the other, is **[[dual-homed|dual-homed]]**: it's your bridge.

## Scanning from the foothold

Options, from simplest to most capable:

1. **Use what's there.** If [[nmap|nmap]] is installed, use it. If not, \`nc -zv host 1-1000\` or even a bash loop over \`/dev/tcp\` will do a basic port check.
2. **Bring a tool.** Upload a static nmap binary.
3. **[[tunnel|Tunnel]] your own tools through the host:**

| Technique | Command | Gives you |
|---|---|---|
| Local forward | \`ssh -L 8080:172.16.10.30:8080 user@dmz\` | \`localhost:8080\` on your box reaches the internal service |
| Dynamic ([[socks\\|SOCKS]]) | \`ssh -D 1080 user@dmz\` + [[proxychains\\|proxychains]] | Any [[tcp\\|TCP]] tool through the pivot |
| [[jump-host\\|Jump host]] | \`ssh -J user@dmz user@internal\` | [[ssh\\|SSH]] straight through |
| [[vpn\\|VPN]]-like | sshuttle, ligolo-ng, chisel | A route to the whole internal [[subnet\\|subnet]] |

Scanning through SOCKS only works for full TCP connections (\`nmap -sT -Pn\`), not [[syn-scan|SYN scans]] or ping. *(This simulator doesn't support tunnels, so in the lab you'll scan directly from the [[foothold|foothold]].)*

## Be quieter inside

Internal networks are increasingly monitored. A /24 sweep from a web server that never talks to anything but the database stands out. Scan only the ports you need, look at what the host already knows (\`/etc/hosts\`, \`arp\`, configs) before you scan, and expect an [[edr|EDR]] agent to notice unusual binaries.

## Defense

- **[[segmentation|Segment]] for real.** The DMZ web server should reach only the specific internal ports it needs (the DB on 5432), not the whole internal subnet. [[deny-by-default|Default-deny]] [[east-west|east-west]] traffic.
- **Authenticate internal services.** "It's only reachable internally" stops being true the moment one DMZ host falls. This is the core idea of [[zero-trust|zero trust]].
- **[[egress-filtering|Egress filtering]].** DMZ hosts rarely need to make arbitrary outbound connections; blocking them breaks most tunnelling tools.
- **Detect.** Alert on internal port scans, new SSH tunnels and logins to DMZ hosts from unusual sources.
- Keep credentials for DMZ hosts out of reach: no shared passwords between external and internal systems.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: through the DMZ',
        brief: `Earlier in this engagement you recovered credentials for a DMZ server; they're in \`~/loot/creds.txt\` on your attack box. The flag is on an **internal** admin service that you can't reach from where you are. Get onto the DMZ host, find out which networks it can see, find the admin service, and read the flag.`,
        flag: 'FLAG{the_dmz_is_a_doorway}',
        hints: [
          'Read `~/loot/creds.txt`, then `ssh` to the DMZ host. Try reaching the internal network from your own box first, to see why you need the pivot.',
          'On dmz01, run `ip a`, `cat /etc/hosts` and `arp -a`. Which subnet is on the second interface? Scan it with `nmap 172.16.10.0/24`.',
          'One internal host runs an HTTP service on 8080. From dmz01: `curl http://172.16.10.30:8080/`, then follow its link to `/admin`.',
        ],
        solution: `
\`\`\`
cat ~/loot/creds.txt                 # svc_backup / Bk!Summer2024 on dmz01 (10.10.40.10)
nmap 172.16.10.0/24                  # from kali: host seems down, no route
ssh svc_backup@10.10.40.10           # password: Bk!Summer2024
ip a                                 # eth1 is 172.16.10.5/24: a second network
cat /etc/hosts                       # ops.corp.lab = 172.16.10.30
nmap 172.16.10.0/24                  # ops.corp.lab: 8080/tcp open
curl http://172.16.10.30:8080/
curl http://172.16.10.30:8080/admin
\`\`\`
The ops console has no authentication because it "can only be reached internally". dmz01 is dual-homed and its firewall allows it to reach everything inside.`,
        scenario: {
          motd: 'kali attack box. Loot from earlier in the engagement is in ~/loot/\n',
          machine: KALI({
            fs: {
              '/home/kali/loot/creds.txt': '# recovered from a leaked backup config\nhost: dmz01.corp.lab (10.10.40.10)\nuser: svc_backup\npass: Bk!Summer2024\n',
              '/home/kali/scope.txt': 'Engagement: Corp internal pentest\nIn scope: 10.10.40.0/24 and anything reachable from it\n',
            },
          }),
          hosts: {
            '10.10.40.10': {
              names: ['dmz01', 'dmz01.corp.lab'],
              ports: {
                22: SSH(),
                80: { service: 'http', version: 'Apache httpd 2.4.52', http: () => html('Corp', '<h1>Corp partner portal</h1><p>Under maintenance.</p>') },
              },
              machine: {
                host: 'dmz01',
                user: 'svc_backup',
                users: { svc_backup: { password: 'Bk!Summer2024' }, www: {} },
                listening: [
                  { port: 22, proc: 'sshd' },
                  { port: 80, proc: 'apache2' },
                ],
                processes: [
                  { pid: 701, user: 'root', cmd: '/usr/sbin/sshd -D' },
                  { pid: 845, user: 'www', cmd: '/usr/sbin/apache2 -k start' },
                ],
                bins: {
                  '/usr/sbin/ip': () => [
                    '1: lo: <LOOPBACK,UP>',
                    '    inet 127.0.0.1/8 scope host lo',
                    '2: eth0: <BROADCAST,MULTICAST,UP>',
                    '    inet 10.10.40.10/24 scope global eth0',
                    '3: eth1: <BROADCAST,MULTICAST,UP>',
                    '    inet 172.16.10.5/24 scope global eth1',
                  ].join('\n'),
                  '/usr/sbin/arp': () => [
                    'Address          HWtype  HWaddress           Iface',
                    '10.10.40.1       ether   52:54:00:12:35:02   eth0',
                    '172.16.10.1      ether   52:54:00:9a:01:01   eth1',
                    '172.16.10.30     ether   52:54:00:9a:01:1e   eth1',
                    '172.16.10.40     ether   52:54:00:9a:01:28   eth1',
                  ].join('\n'),
                },
                fs: {
                  '/usr/sbin/ip': { c: '\x7fELF', m: '755' },
                  '/usr/sbin/arp': { c: '\x7fELF', m: '755' },
                  '/etc/hosts': '127.0.0.1 localhost\n10.10.40.10 dmz01.corp.lab dmz01\n# internal\n172.16.10.30 ops.corp.lab ops\n172.16.10.40 db01.corp.lab db01\n',
                  '/home/svc_backup/backup.sh': '#!/bin/sh\n# nightly dump to internal db host\npg_dump -h db01.corp.lab -U backup corp > /srv/backup/corp.sql\n',
                  '/home/svc_backup/.bash_history': 'ip a\ncurl http://ops.corp.lab:8080/health\n./backup.sh\n',
                },
              },
            },
            '172.16.10.30': {
              names: ['ops.corp.lab', 'ops'],
              internal: true,
              ports: {
                8080: {
                  service: 'http-proxy', version: 'Jetty 9.4.51 (Corp Ops Console)',
                  http: (req) => {
                    if (req.path === '/') return html('Ops Console', '<h1>Corp Ops Console</h1><p>Authentication: <b>disabled</b> (trusted network)</p><ul><li><a href="/admin">/admin</a>: service controls</li><li><a href="/health">/health</a></li></ul>')
                    if (req.path === '/health') return { body: { status: 'ok' } }
                    if (req.path === '/admin') return html('Ops admin', '<h1>Service controls</h1><p>Restart, deploy, rotate secrets.</p><p>Vault unseal hint: FLAG{the_dmz_is_a_doorway}</p>')
                    return { status: 404, body: html('404', '<h1>404 Not Found</h1>') }
                  },
                },
              },
            },
            '172.16.10.40': {
              names: ['db01.corp.lab', 'db01'],
              internal: true,
              ports: { 5432: { service: 'postgresql', version: 'PostgreSQL DB 14.11' } },
            },
          },
        },
        test: { shell: ['cat /home/kali/loot/creds.txt', 'ssh svc_backup@10.10.40.10', 'Bk!Summer2024', 'nmap 172.16.10.0/24', 'curl http://172.16.10.30:8080/admin'] },
      },
    },
  ],
}

/* Module 1: Linux foundations, taught the way an attacker uses them.
   Lab format (shared by every module):
     challenge: {
       type: 'terminal' | 'browser' | 'quiz',
       title, brief (markdown), flag, hints: [markdown], solution (markdown),
       scenario: { machine: {...Machine spec}, hosts: {...}, startUrl, motd, alertFlag },
       test: { shell: [lines] } | { http: [requests] }   // used by tools/check-labs.mjs
     }
   Every flag is plain text in this file: the site runs fully in your browser, so
   the honour system applies. Solve it in the lab, not in the source. */

export const m01 = {
  id: 'm01-linux',
  num: 1,
  status: 'ready',
  level: 'Beginner',
  title: 'Linux Foundations for Attackers',
  summary: 'The rules of the game, then the Linux you need to find secrets, read permissions and spot the first privilege-escalation paths.',
  intro: `You have used Linux as a developer: \`cd\`, \`ls\`, maybe \`grep\`. This module looks at the same machine as an attacker does. Where are secrets left lying around? Who can read what, and why? Which programs run with more power than the person who starts them?

Every challenge drops you into a **simulated** Linux shell in your browser. Nothing runs on your real computer.`,
  lessons: [
    {
      id: 'mindset',
      title: 'How attackers think (and the rules)',
      summary: 'The attack lifecycle, what a CTF flag is, and the legal line.',
      minutes: 10,
      body: `
## You already think like half an attacker

As a backend engineer you ask *"how should this work?"* An attacker asks *"what does this actually do when I give it something nobody planned for?"* Most real vulnerabilities are not exotic: they are a missing check, a trusted input that shouldn't be, or a permission set too wide.

## The attack lifecycle

Almost every engagement (a [[pentest|pentest]], a [[ctf|CTF]] box, a real intrusion) moves through the same stages:

| Stage | Question it answers | Examples |
|---|---|---|
| **[[recon\\|Recon]]** | What exists? | Port scans, [[subdomain\\|subdomains]], reading [[js-bundle\\|JS bundles]] |
| **[[enumeration\\|Enumeration]]** | What exactly is running, in which version? | Service [[banner\\|banners]], [[content-discovery\\|directory brute-force]], \`sudo -l\` |
| **Initial access** | How do I get *any* [[foothold\\|foothold]]? | [[sqli\\|SQL injection]], leaked credentials, [[command-injection\\|command injection]] |
| **[[privesc\\|Privilege escalation]]** | How do I go from a low user to [[root\\|root]]/admin? | [[suid\\|SUID]] binaries, sudo misconfig, kernel bugs |
| **[[post-exploitation\\|Post-exploitation]]** | What can I reach from here? | [[credential-reuse\\|Credential reuse]], [[pivoting\\|pivoting]] to internal hosts |

Most time goes into **recon and enumeration**. The exploit itself is often one line once you've found the right place.

## Common terms

- **[[rce|RCE]] (Remote Code Execution)**: making a server run commands you choose. The most severe class of web bug.
- **PE / privesc (Privilege Escalation)**: going from a user you control to one with more rights (usually root).
- **[[primitive|Primitive]]**: a capability a bug gives you, e.g. "arbitrary file read" or "write 8 bytes anywhere". Exploits chain primitives together.
- **[[cve|CVE]]**: a public ID for a known vulnerability, e.g. CVE-2021-44228 ([[log4shell|Log4Shell]]).
- **[[zero-day|0-day]] / [[n-day|N-day]]**: a bug unknown to the vendor (no patch yet) vs. one already disclosed (patch exists, but not everyone has applied it).

## Flags

Each challenge hides a **flag**: a string like \`FLAG{some_text}\`. Finding it proves you completed the objective. Paste it into the box under the lab.

## The legal line

> Only test systems you own or have **written permission** to test. Scanning, logging in to, or exploiting someone else's system without [[authorization|authorization]] is a crime in most countries, even "just to look".

Legal places to practise beyond this site: your own VMs, the [[docker|Docker]] labs in this repo, and platforms built for it (Hack The Box, TryHackMe, PortSwigger Web Security Academy, OverTheWire), plus [[bug-bounty|bug bounty]] programs *within their published scope*.
`,
      challenge: {
        type: 'quiz',
        title: 'Check: the ground rules',
        brief: 'Get every answer right to complete the lesson.',
        questions: [
          {
            q: 'You found a login page on a company website while browsing. What are you allowed to do?',
            options: ['Try a few default passwords, since it is public', 'Nothing beyond normal use unless they have a bug bounty or you have written permission', 'Run a vulnerability scanner as long as you don’t exploit anything', 'Anything, as long as you report it afterwards'],
            answer: 1,
            why: 'Being publicly reachable is not permission. Scanning and password guessing without authorization are illegal in most places; a bug bounty only covers what its scope says.',
          },
          {
            q: 'A bug lets you make the web server run `id` and see the output. What is this called?',
            options: ['Privilege escalation', 'Remote code execution (RCE)', 'Cross-site scripting', 'Enumeration'],
            answer: 1,
            why: 'Running commands of your choice on a remote server is RCE. Privilege escalation is what you do *after*, to gain more rights on that machine.',
          },
          {
            q: 'You have a shell as `www-data` and want root. Which stage of the lifecycle is this?',
            options: ['Recon', 'Initial access', 'Privilege escalation', 'Post-exploitation'],
            answer: 2,
            why: 'You already have a foothold; going to a more powerful user is privilege escalation.',
          },
          {
            q: 'What is an N-day vulnerability?',
            options: ['A bug that takes N days to exploit', 'A publicly known bug for which a patch exists, but targets may not have applied it', 'A bug the vendor doesn’t know about yet', 'A bug that only works on day N of the month'],
            answer: 1,
            why: 'N-days are already disclosed. They are what most real attacks use, because patching is slow. 0-days are the unknown ones.',
          },
        ],
      },
    },

    {
      id: 'filesystem',
      title: 'Moving around and finding hidden files',
      summary: 'The filesystem layout, dotfiles, and where secrets hide.',
      minutes: 15,
      body: `
## The layout that matters

Linux puts everything in one tree starting at \`/\`. The directories worth knowing as an attacker:

| Path | What lives there | Why you care |
|---|---|---|
| \`/home/<user>\` | Each user's files | Notes, [[ssh-key\\|SSH keys]], [[shell-history\\|shell history]], config files with passwords |
| \`/root\` | [[root\\|root]]'s home | Usually the final flag; not readable by normal users |
| \`/etc\` | System config | Users ([[etc-passwd\\|\`/etc/passwd\`]]), [[sudo\\|sudo]] rules, service configs |
| \`/var/www\`, \`/opt\`, \`/srv\` | Web apps and third-party software | Database credentials in config files |
| \`/var/log\` | Logs | Usernames, sometimes passwords typed in the wrong field |
| \`/tmp\` | Scratch space anyone can write | Where you drop your own tools |

## The commands

\`\`\`
pwd                 # where am I?
ls                  # list files
ls -la              # long listing, including hidden files
cd /etc             # go somewhere (absolute path)
cd ..               # up one level
cd ~                # back to your home
cat file.txt        # print a file
\`\`\`

## Hidden files

A file whose name starts with a dot (\`.bash_history\`, \`.ssh\`, [[dotenv|\`.env\`]]) is hidden from plain \`ls\`. It is not secret or protected in any way; it's just not shown. **Always use \`ls -la\`.**

The \`-l\` flag shows the long format. Read it left to right:

\`\`\`
-rw-r--r-- 1 alice alice  220 Jan 12 09:14 .profile
│└┬┘└┬┘└┬┘   └─┬─┘ └─┬─┘
│ │  │  │      │     └ group
│ │  │  │      └ owner
│ │  │  └ others' permissions
│ │  └ group's permissions
│ └ owner's permissions
└ type: - file, d directory
\`\`\`

The next lesson is all about those [[permission-bits|permission letters]].

> **Tip:** Press **Tab** to complete file names and **↑** to bring back your last command. Type \`help\` in any lab to see what the simulator supports.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: the developer left something behind',
        brief: `You have a shell on a dev box as **dev**. A previous developer kept notes somewhere in your home directory, some of them hidden. Find the flag.`,
        flag: 'FLAG{dotfiles_are_not_secret}',
        hints: [
          'Plain `ls` hides files whose names start with a dot. Which flag shows them?',
          'There is a hidden *directory* too. `cd` into it and list again with `ls -la`.',
        ],
        solution: `
\`\`\`
ls -la                 # reveals .notes/ and .bash_history
cd .notes
ls -la                 # reveals .todo
cat .todo
\`\`\``,
        scenario: {
          motd: 'Welcome to devbox. Type "help" for available commands.\n',
          machine: {
            host: 'devbox',
            user: 'dev',
            users: { dev: {} },
            fs: {
              '/home/dev/README.md': '# devbox\nNothing interesting here. Or is there?\n',
              '/home/dev/project/app.js': "const express = require('express')\n// TODO: move secrets out of the repo\n",
              '/home/dev/.bash_history': 'cd project\nnpm start\nls\ncd ~/.notes\n',
              '/home/dev/.notes/meeting.txt': 'Standup moved to 10:00.\n',
              '/home/dev/.notes/.todo': '- rotate the staging keys\n- remember: FLAG{dotfiles_are_not_secret}\n',
            },
          },
        },
        test: { shell: ['cat /home/dev/.notes/.todo'] },
      },
    },

    {
      id: 'permissions',
      title: 'Users, groups and permissions',
      summary: 'rwx, owners and groups, and how one wrong bit leaks a file.',
      minutes: 20,
      body: `
## Who am I?

\`\`\`
whoami        # your username
id            # your uid, gid and every group you belong to
cat /etc/passwd   # every account on the system (readable by everyone)
\`\`\`

\`id\` is the first command to run on any box. **Groups matter**: if you're in a group, you get that group's permissions on its files.

## Reading permission bits

Each file has three sets of \`rwx\`: **owner**, **group**, **others**.

| Letter | On a file | On a directory |
|---|---|---|
| \`r\` | read contents | list the names inside |
| \`w\` | change contents | create/delete files inside |
| \`x\` | run it as a program | enter it (\`cd\`) and reach files inside |

The [[kernel|kernel]] checks them in order: if you're the **owner**, only the owner bits count. Otherwise, if you're in the **group**, only the group bits count. Otherwise, the **others** bits.

Permissions are often written as [[octal-permissions|octal]] numbers: r=4, w=2, x=1, added per set.

| Octal | Letters | Meaning |
|---|---|---|
| \`600\` | \`rw-------\` | Only the owner can read/write. Right for private keys. |
| \`640\` | \`rw-r-----\` | Owner writes, group reads, others nothing. |
| \`644\` | \`rw-r--r--\` | Everyone can read. Fine for public files, a leak for secrets. |
| \`755\` | \`rwxr-xr-x\` | Everyone can run and read. Normal for programs and dirs. |
| \`777\` | \`rwxrwxrwx\` | Anyone can change it. Almost always a bug. |

## Why this matters to an attacker

The classic mistakes:

- A **backup** of a sensitive file (\`shadow.bak\`, \`db.sql.bak\`, \`config.php.old\`) created with default \`644\` permissions, readable by everyone, even though the original was locked down.
- A **group** with broad read access that more people are in than intended (\`adm\` can read logs, \`docker\` is effectively [[root|root]]; more in a later module).
- A **[[world-writable|world-writable]] script** that a privileged user runs.

Look for them with \`ls -la\` in interesting directories like \`/opt\`, \`/var/backups\` and \`/etc\`.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: one backup too many',
        brief: `You're logged in as **intern**. The flag is in \`/root/flag.txt\`, which you can't read. But an admin has been making backups, and one of the files they touched is readable by a group you belong to. Find a way to the flag.`,
        flag: 'FLAG{group_perms_matter}',
        hints: [
          'Start with `id`. Which groups are you in, besides your own?',
          'Look around `/var/backups` and `/opt` with `ls -la`. Compare each file’s group to your groups.',
          'One readable file contains the flag directly. `cat` it.',
        ],
        solution: `
\`\`\`
id                      # groups=...,1003(auditors)
ls -la /var/backups     # flag.txt.bak is rw-r----- root auditors
cat /var/backups/flag.txt.bak
\`\`\`
The original \`/root/flag.txt\` is protected, but the backup was created with group read access for **auditors**, and you're an auditor.`,
        scenario: {
          machine: {
            host: 'fileserver',
            user: 'intern',
            users: { intern: { groups: ['auditors'] }, alice: {} },
            fs: {
              '/root/flag.txt': { c: 'FLAG{group_perms_matter}\n', m: '600' },
              '/var/backups': { d: true, m: '755' },
              '/var/backups/passwd.bak': { c: 'root:x:0:0:root:/root:/bin/bash\n', m: '600' },
              '/var/backups/flag.txt.bak': { c: 'FLAG{group_perms_matter}\n', m: '640', o: 'root', g: 'auditors' },
              '/var/backups/notes.bak': { c: 'old meeting notes\n', m: '640', o: 'root', g: 'root' },
              '/opt/report.txt': { c: 'Q3 report: nothing to see.\n', m: '644' },
              '/home/alice/todo.txt': { c: 'buy milk\n', m: '600', o: 'alice' },
            },
          },
        },
        test: { shell: ['cat /var/backups/flag.txt.bak'] },
      },
    },

    {
      id: 'find-grep',
      title: 'Searching a whole machine: find and grep',
      summary: 'Locate files by name, owner and permission; search contents for secrets.',
      minutes: 20,
      body: `
## find: search by file attributes

\`find\` walks a directory tree and prints every path that matches your tests.

\`\`\`
find / -name "*.conf"                 # by name (quote the pattern!)
find /home -type f                    # only files (d = directories)
find / -user alice                    # owned by alice
find / -writable -type f              # files *you* can write
find / -perm -4000                    # SUID files (next lesson)
find / -name "*.bak" 2>/dev/null      # hide "Permission denied" noise
\`\`\`

\`2>/dev/null\` throws away error messages (stream 2). When you search from \`/\` as a normal user, you'll get hundreds of "Permission denied" lines otherwise.

## grep: search inside files

\`\`\`
grep password config.ini           # lines containing "password"
grep -i password config.ini        # case-insensitive
grep -rn "password" /var/www       # recursive, with line numbers
grep -ri "api[_-]key" /opt 2>/dev/null
\`\`\`

## Pipes: chaining tools

The \`|\` sends one command's output into the next. This is how you shape output:

\`\`\`
cat /etc/passwd | grep bash          # only users with a real shell
cat /etc/passwd | cut -d: -f1        # just the usernames
grep -r "Failed" /var/log | wc -l    # count failed logins
\`\`\`

## What to grep for

Credentials leak into predictable places. Search for: \`password\`, \`passwd\`, \`pwd\`, \`secret\`, \`token\`, \`api_key\`, \`DB_\`, \`BEGIN RSA PRIVATE KEY\`. Look in [[web-root|web roots]], [[dotenv|\`.env\`]] files, logs, [[shell-history|shell histories]] and backups.

## Credential reuse

Once you find a password, **try it everywhere**: other users (\`su\`), [[ssh|SSH]], databases, the web admin panel. People reuse passwords, and so do [[service-account|service accounts]].

\`\`\`
su alice            # become alice (asks for alice's password)
\`\`\`
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: needle in /var/log',
        brief: `You're **webdev** on an app server. The flag belongs to the user **deploy** (\`/home/deploy/flag.txt\`). Somebody, at some point, wrote deploy's password somewhere they shouldn't have. Find it, become deploy with \`su deploy\`, and read the flag.`,
        flag: 'FLAG{logs_remember_everything}',
        hints: [
          'Search file *contents* for words like `password`. Where do apps write things down?',
          'Try `grep -ri password /var/log 2>/dev/null`.',
          'Once you have the password: `su deploy`, type it at the prompt, then `cat ~/flag.txt`.',
        ],
        solution: `
\`\`\`
grep -ri password /var/log 2>/dev/null
# /var/log/app/deploy.log: ... login failed for user=deploy password=Winter2024!
su deploy        # password: Winter2024!
cat /home/deploy/flag.txt
\`\`\`
A deploy script logged the full request, including the password, on a failed login. Logs are a goldmine.`,
        scenario: {
          machine: {
            host: 'app01',
            user: 'webdev',
            users: { webdev: {}, deploy: { password: 'Winter2024!' } },
            fs: {
              '/home/deploy': { d: true, m: '700', o: 'deploy' },
              '/home/deploy/flag.txt': { c: 'FLAG{logs_remember_everything}\n', m: '600', o: 'deploy' },
              '/var/log/app': { d: true, m: '755' },
              '/var/log/app/access.log': 'GET / 200\nGET /health 200\nPOST /login 302\n',
              '/var/log/app/deploy.log': '2024-01-10 deploy start\n2024-01-10 git pull ok\n2024-01-11 ERROR login failed for user=deploy password=Winter2024! host=10.0.0.4\n2024-01-11 retry ok\n',
              '/var/log/auth.log': { c: 'sshd: Accepted publickey for root\n', m: '640', o: 'root', g: 'adm' },
              '/var/www/app/config.ini': '[db]\nhost=localhost\nuser=app\n; password moved to vault\n',
              '/home/webdev/notes.txt': 'ask deploy for staging access\n',
            },
          },
        },
        test: { shell: ['grep -ri password /var/log 2>/dev/null', 'su deploy', 'Winter2024!', 'cat /home/deploy/flag.txt'] },
      },
    },

    {
      id: 'processes-env',
      title: 'Processes, environment and history',
      summary: 'What is running, with which arguments, and what users typed before you.',
      minutes: 15,
      body: `
## What's running?

\`\`\`
ps aux        # every process, with owner and full command line
ss -tlnp      # ports this machine listens on
\`\`\`

Developers pass secrets as **[[argv|command-line arguments]]** all the time: \`mysql -u root -pS3cret\`, \`--api-key=...\`. Every user on the machine can see every process's command line with \`ps aux\`. That is a leak.

Services listening only on \`127.0.0.1\` don't show up in an external port scan, but \`ss\` shows them from inside. That's often an admin panel or database nobody hardened "because it's internal".

## Environment variables

\`\`\`
env           # your environment
echo $PATH    # one variable
\`\`\`

The [[twelve-factor|twelve-factor]] pattern puts config, including secrets, in [[environment-variable|environment variables]]. Look for \`DATABASE_URL\`, \`AWS_SECRET_ACCESS_KEY\`, \`*_TOKEN\`.

## Shell history

Bash saves commands to [[shell-history|\`~/.bash_history\`]]. People type passwords into commands, or paste them into the wrong prompt:

\`\`\`
cat ~/.bash_history
cat /home/*/.bash_history 2>/dev/null
\`\`\`

## Defense note (for your own servers)

- Pass secrets via files with \`600\` permissions or a [[secret-manager|secret manager]], not argv.
- \`hidepid=2\` on [[proc|\`/proc\`]] hides other users' processes.
- Set \`HISTCONTROL=ignorespace\` and prefix sensitive commands with a space. Better yet, never type secrets into a shell.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: a password in plain sight',
        brief: `You're **guest** on a database server. The flag is in the **dba** user's home. Something running on this box is leaking dba's credentials to anyone who looks. Find it, \`su dba\`, read the flag.`,
        flag: 'FLAG{argv_is_public}',
        hints: [
          'List *every* process on the machine, not just yours.',
          '`ps aux`: read the full command lines. Look for something that takes a password flag.',
        ],
        solution: `
\`\`\`
ps aux
# dba  2117 /usr/bin/backup-runner --user dba --password Tr0ub4dor&3 --target /srv/db
su dba          # password: Tr0ub4dor&3
cat ~/flag.txt
\`\`\``,
        scenario: {
          machine: {
            host: 'db01',
            user: 'guest',
            users: { guest: {}, dba: { password: 'Tr0ub4dor&3' }, postgres: {} },
            processes: [
              { pid: 812, user: 'root', cmd: '/usr/sbin/sshd -D' },
              { pid: 901, user: 'postgres', cmd: '/usr/lib/postgresql/15/bin/postgres -D /var/lib/postgresql/15/main' },
              { pid: 2117, user: 'dba', cmd: '/usr/bin/backup-runner --user dba --password Tr0ub4dor&3 --target /srv/db' },
              { pid: 2201, user: 'root', cmd: '/usr/sbin/cron -f' },
            ],
            listening: [
              { port: 22, proc: 'sshd' },
              { port: 5432, addr: '127.0.0.1', proc: 'postgres' },
            ],
            fs: {
              '/home/dba': { d: true, m: '700', o: 'dba' },
              '/home/dba/flag.txt': { c: 'FLAG{argv_is_public}\n', m: '600', o: 'dba' },
              '/home/guest/.bash_history': 'ls\nwhoami\nps\nexit\n',
            },
          },
        },
        test: { shell: ['ps aux', 'su dba', 'Tr0ub4dor&3', 'cat /home/dba/flag.txt'] },
      },
    },

    {
      id: 'suid-sudo-intro',
      title: 'First taste of privilege escalation: sudo and SUID',
      summary: 'Programs that run with someone else’s power, and how that goes wrong.',
      minutes: 25,
      body: `
## sudo: running a command as root, on purpose

\`sudo\` lets an admin say "user X may run command Y as [[root|root]]". The rules live in [[sudoers|\`/etc/sudoers\`]]. As a user, you can ask what *you* are allowed to do:

\`\`\`
sudo -l
\`\`\`

Output like this is an attacker's favourite:

\`\`\`
User bob may run the following commands on host:
    (root) NOPASSWD: /usr/bin/find
\`\`\`

The admin meant "bob can search the whole disk". But \`find\` has an \`-exec\` option that runs **any command**, and under [[sudo|sudo]] it runs as root:

\`\`\`
sudo find . -exec /bin/sh \\; -quit
\`\`\`

That's a root shell. Many ordinary programs can spawn a shell, read files or write files: \`find\`, \`vim\`, \`less\`, \`awk\`, \`tar\`, \`git\`, \`env\`, \`python\`… The project **[[gtfobins|GTFOBins]]** (gtfobins.github.io) catalogues exactly how for each one. Whitelisting a program in sudo is only safe if that program can't do anything else.

## SUID: a program that always runs as its owner

A file with the **[[suid|SUID]]** bit runs with the *owner's* privileges no matter who starts it. You see it as an \`s\` in the owner's execute slot:

\`\`\`
-rwsr-xr-x 1 root root  54256 /usr/bin/passwd
   ^
\`\`\`

\`passwd\` needs it: you're allowed to change *your* password, but the password database is root-only, so the program runs as root and is careful to only touch your entry.

Find every SUID program on the box:

\`\`\`
find / -perm -4000 -type f 2>/dev/null
\`\`\`

Most results are normal (\`passwd\`, \`su\`, \`mount\`). You're looking for the **unusual** one: a copy of \`find\`, \`bash\`, or a custom tool in \`/usr/local/bin\` or \`/opt\`.

## The \`-p\` detail

When bash or sh starts as a SUID program, it deliberately **drops** the borrowed privileges unless you pass \`-p\` (preserve). That's why GTFOBins recipes for SUID say \`/bin/sh -p\`. Run \`id\` afterwards: \`euid=0(root)\` means you have root's power, even though your [[uid|real uid]] is still yours.

## Defense

- Grant sudo for specific *scripts with fixed arguments*, never for general-purpose tools.
- Audit SUID files regularly; remove the bit from anything that doesn't need it (\`chmod u-s\`).
- Use [[linux-capabilities|capabilities]] or a small dedicated helper instead of a SUID root binary.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: root via a "harmless" tool',
        brief: `You're **support** on a helpdesk box. Read \`/root/flag.txt\`. There are two separate ways to root on this machine. Finding either one is enough.`,
        flag: 'FLAG{gtfobins_ftw}',
        hints: [
          'Two questions to ask on any box: "what may I run with sudo?" and "which programs run as root no matter who starts them?"',
          '`sudo -l` shows a rule. `find / -perm -4000 2>/dev/null` shows the SUID programs. One is not normal.',
          'For the sudo rule: `sudo less /root/flag.txt` works because less reads files as root. For the SUID `find`: `find . -exec /bin/sh -p \\;` then `id` and `cat /root/flag.txt`.',
        ],
        solution: `
**Path 1, sudo:**
\`\`\`
sudo -l                    # (root) NOPASSWD: /usr/bin/less
sudo less /root/flag.txt   # less runs as root, so it can read it
\`\`\`

**Path 2, SUID:**
\`\`\`
find / -perm -4000 2>/dev/null   # /usr/local/bin/find stands out
/usr/local/bin/find . -exec /bin/sh -p \\;
id                                # euid=0(root)
cat /root/flag.txt
\`\`\``,
        scenario: {
          machine: {
            host: 'helpdesk',
            user: 'support',
            users: { support: {} },
            sudo: { support: [{ cmd: '/usr/bin/less' }] },
            fs: {
              '/root/flag.txt': { c: 'FLAG{gtfobins_ftw}\n', m: '600' },
              '/usr/bin/less': { c: '\x7fELF', m: '755' },
              '/usr/bin/passwd': { c: '\x7fELF', m: '4755' },
              '/usr/bin/su': { c: '\x7fELF', m: '4755' },
              '/usr/bin/mount': { c: '\x7fELF', m: '4755' },
              '/usr/local/bin/find': { c: '\x7fELF', m: '4755' },
              '/home/support/tickets.txt': '#4411 printer on floor 2 jammed\n#4412 password reset for kim\n',
            },
          },
        },
        test: { shell: ['/usr/local/bin/find . -exec /bin/sh -p \\;', 'cat /root/flag.txt'] },
      },
    },
  ],
}

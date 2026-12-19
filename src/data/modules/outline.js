/* Modules 5–12: the rest of the roadmap, as an outline. Each lesson carries a
   one-line challengeIdea so the whole path is visible. These get written out
   (bodies + labs) in later passes, deepest-first. */

export const outlineModules = [
  {
    id: 'm05-authn', num: 5, status: 'outline', level: 'Intermediate',
    title: 'Authentication, Sessions and Access Control',
    summary: 'How logins, tokens and permission checks are built — and the specific ways each one fails.',
    lessons: [
      { id: 'sessions', title: 'Sessions, cookies and JWTs', summary: 'Server sessions vs stateless tokens; where each stores trust.', challengeIdea: 'Forge a session by flipping an isAdmin claim in an unsigned JWT.' },
      { id: 'broken-auth', title: 'Broken authentication', summary: 'Credential stuffing, weak resets, remember-me tokens.', challengeIdea: 'Take over an account through a guessable password-reset token.' },
      { id: 'jwt-attacks', title: 'JWT attacks', summary: 'alg=none, key confusion, weak HMAC secrets.', challengeIdea: 'Crack a weak HS256 secret offline and mint an admin token.' },
      { id: 'idor', title: 'IDOR and broken object-level authz', summary: 'The #1 API bug: missing "is this yours?" checks.', challengeIdea: 'Read another user’s invoice by changing an id in the URL.' },
      { id: 'oauth', title: 'OAuth and SSO pitfalls', summary: 'redirect_uri, state, and token leakage.', challengeIdea: 'Steal an auth code via an open redirect in redirect_uri.' },
      { id: 'mfa-bypass', title: 'MFA and rate-limit bypasses', summary: 'Response tampering, race windows, backup-code abuse.', challengeIdea: 'Bypass a 2FA gate the server never actually enforces.' },
    ],
  },
  {
    id: 'm06-appsec', num: 6, status: 'outline', level: 'Intermediate',
    title: 'Server-Side App Security in Depth',
    summary: 'More bugs that live in backend code you’d actually write: uploads, deserialization, XXE, mass assignment and races.',
    lessons: [
      { id: 'file-upload', title: 'File uploads', summary: 'Content-type lies, overwrites, zip slip.', challengeIdea: 'Get a webshell past an extension filter and read the flag.' },
      { id: 'deserialization', title: 'Insecure deserialization', summary: 'Node, Python pickle, Java gadget chains.', challengeIdea: 'Trigger code execution via a crafted serialized object.' },
      { id: 'xxe', title: 'XML external entities (XXE)', summary: 'When the XML parser reads files for you.', challengeIdea: 'Read /etc/passwd through an XML import endpoint.' },
      { id: 'smuggling', title: 'Request smuggling and cache poisoning', summary: 'When proxies and servers disagree about where a request ends.', challengeIdea: 'Poison a cached page so every visitor gets your response.' },
      { id: 'mass-assignment', title: 'Mass assignment and prototype pollution', summary: 'Binding you didn’t mean to allow.', challengeIdea: 'Flip a privilege by polluting an object during JSON merge.' },
      { id: 'race', title: 'Race conditions and TOCTOU', summary: 'Concurrency bugs with security impact.', challengeIdea: 'Redeem a one-time coupon twice through a race window.' },
    ],
  },
  {
    id: 'm07-crypto', num: 7, status: 'outline', level: 'Intermediate',
    title: 'Applied Crypto Failures',
    summary: 'You don’t break AES — you break how people use it. Padding, ECB, nonce reuse, length extension.',
    lessons: [
      { id: 'encoding-vs-crypto', title: 'Encoding, hashing, encryption', summary: 'Telling apart base64, hashes, MACs and ciphers.', challengeIdea: 'Identify and decode a chain of encodings to recover a flag.' },
      { id: 'ecb', title: 'ECB and the penguin', summary: 'Why block patterns leak, and cut-and-paste attacks.', challengeIdea: 'Forge an admin cookie by rearranging ECB blocks.' },
      { id: 'padding-oracle', title: 'Padding oracles', summary: 'Decrypting CBC without the key.', challengeIdea: 'Decrypt a token byte-by-byte against a padding oracle.' },
      { id: 'hash-length-ext', title: 'Hash length extension', summary: 'Forging MACs built as hash(secret‖message).', challengeIdea: 'Append an admin=1 param and forge a valid signature.' },
      { id: 'weak-random', title: 'Predictable randomness', summary: 'Seeded PRNGs, token guessing, timing.', challengeIdea: 'Predict the next password-reset token from earlier ones.' },
    ],
  },
  {
    id: 'm08-linux-privesc', num: 8, status: 'outline', level: 'Advanced',
    title: 'Linux Privilege Escalation',
    summary: 'From a shell to root: enumeration, SUID/sudo abuse, capabilities, cron, PATH and GTFOBins thinking.',
    lessons: [
      { id: 'enum', title: 'Local enumeration', summary: 'What to look at first, and why, after you land a shell.', challengeIdea: 'Enumerate a box and find three escalation paths.' },
      { id: 'suid-sudo', title: 'SUID binaries and sudo rules', summary: 'Abusing trusted programs to run as root.', challengeIdea: 'Escalate via a sudo-allowed binary (GTFOBins-style).' },
      { id: 'capabilities', title: 'Linux capabilities', summary: 'cap_setuid, cap_dac_override and friends.', challengeIdea: 'Use a file capability to read a root-only file.' },
      { id: 'cron-path', title: 'Cron jobs, writable PATH and scripts', summary: 'Hijacking what root runs on a schedule.', challengeIdea: 'Hijack a root cron job through a writable script.' },
      { id: 'nfs-containers', title: 'NFS, Docker groups and container escapes', summary: 'Group membership and misconfig as root paths.', challengeIdea: 'Escape to the host via the docker group.' },
    ],
  },
  {
    id: 'm09-os-internals', num: 9, status: 'outline', level: 'Advanced',
    title: 'Operating System Internals for Attackers',
    summary: 'A systems engineer’s view of the OS: syscalls, processes, virtual memory, the ELF format and the stack.',
    lessons: [
      { id: 'syscalls', title: 'Syscalls and the user/kernel boundary', summary: 'How user code asks the kernel for everything.', challengeIdea: 'Trace a program’s syscalls and spot the one that leaks a secret.' },
      { id: 'processes-memory', title: 'Processes, virtual memory and /proc', summary: 'Address spaces, permissions, and what /proc exposes.', challengeIdea: 'Recover a secret from a process’s memory map and environ.' },
      { id: 'elf', title: 'The ELF format and linking', summary: 'Sections, the GOT/PLT, static vs dynamic linking.', challengeIdea: 'Read an ELF’s symbols and strings to find a backdoor check.' },
      { id: 'stack', title: 'The stack and calling conventions', summary: 'Frames, saved return addresses, registers.', challengeIdea: 'Trace a stack frame and predict what overwrites the return address.' },
      { id: 'mitigations', title: 'Modern mitigations', summary: 'ASLR, NX, stack canaries, PIE, RELRO.', challengeIdea: 'Match each mitigation to the attack it stops.' },
    ],
  },
  {
    id: 'm10-binary', num: 10, status: 'outline', level: 'Advanced',
    title: 'Memory-Corruption and Binary Exploitation',
    summary: 'The classic path to RCE in native code: overflows, shellcode, ret2libc and ROP — taught conceptually with guided labs.',
    lessons: [
      { id: 'buffer-overflow', title: 'Stack buffer overflows', summary: 'Overwriting the saved return address.', challengeIdea: 'Overflow a buffer to redirect execution to a hidden function.' },
      { id: 'shellcode', title: 'Shellcode and format strings', summary: 'What a payload is; %n and info leaks.', challengeIdea: 'Use a format-string leak to defeat ASLR in a lab.' },
      { id: 'ret2libc-rop', title: 'ret2libc and ROP', summary: 'Reusing existing code when the stack is non-executable.', challengeIdea: 'Chain gadgets to call system("/bin/sh") in a guided simulator.' },
      { id: 'heap', title: 'Heap exploitation primitives', summary: 'Use-after-free and overflow basics, conceptually.', challengeIdea: 'Reason through a use-after-free to hijack a function pointer.' },
    ],
  },
  {
    id: 'm11-cve', num: 11, status: 'outline', level: 'Advanced',
    title: 'Vulnerability Research: CVEs, N-days and 0-days',
    summary: 'How bugs become CVEs, how to read advisories and patches, how to hunt, and how disclosure works.',
    lessons: [
      { id: 'cve-ecosystem', title: 'The CVE ecosystem', summary: 'CVE, NVD, CVSS, CWE, KEV — what each is for.', challengeIdea: 'Triage three advisories by real-world risk, not raw CVSS.' },
      { id: 'reading-cves', title: 'Reading a CVE and its patch', summary: 'From advisory to the diff that fixed it.', challengeIdea: 'Locate the vulnerable line from a described patch diff.' },
      { id: 'nday', title: 'N-day analysis and patch diffing', summary: 'Turning a public fix into an understanding of the bug.', challengeIdea: 'Patch-diff two versions to find the removed unsafe call.' },
      { id: 'finding-bugs', title: 'Finding your own bugs', summary: 'Code review, fuzzing, and variant analysis.', challengeIdea: 'Fuzz a parser in-page and find the input that crashes it.' },
      { id: 'disclosure', title: 'Responsible disclosure and bounties', summary: 'CVD, safe-harbor, scope, and writing a good report.', challengeIdea: 'Write a disclosure report for a bug you found earlier.' },
    ],
  },
  {
    id: 'm12-kernel', num: 12, status: 'outline', level: 'Expert',
    title: 'The Linux Kernel as a Target',
    summary: 'Kernel architecture for exploit developers: modules, syscalls, memory, classic bug classes and the current defenses.',
    lessons: [
      { id: 'kernel-arch', title: 'Kernel architecture and modules', summary: 'Monolithic design, LKMs, and the syscall table.', challengeIdea: 'Map a syscall from user call to kernel handler.' },
      { id: 'kernel-memory', title: 'Kernel memory and the SLUB allocator', summary: 'kmalloc, slabs, and where kernel objects live.', challengeIdea: 'Reason about object reuse in a freed-then-reallocated slab.' },
      { id: 'kernel-bugs', title: 'Kernel bug classes', summary: 'UAF, race conditions, refcount and integer bugs.', challengeIdea: 'Classify famous kernel CVEs by bug class.' },
      { id: 'kernel-exploit', title: 'From bug to root', summary: 'cred structs, ret2usr, and privilege-escalation primitives.', challengeIdea: 'Walk the steps from a UAF to overwriting a cred struct.' },
      { id: 'kernel-defense', title: 'KASLR, SMEP/SMAP, KPTI, lockdown', summary: 'What modern kernels do to stop all of the above.', challengeIdea: 'Match each kernel defense to the technique it breaks.' },
    ],
  },
]

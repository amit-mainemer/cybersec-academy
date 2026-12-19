# A small Ubuntu box with three classic privilege-escalation mistakes.
FROM ubuntu:24.04
# retry/timeout options so a slow mirror doesn't fail the build
RUN printf 'Acquire::Retries "5";\nAcquire::http::Timeout "30";\n' > /etc/apt/apt.conf.d/80-retries \
 && apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      openssh-server sudo cron less procps iproute2 && rm -rf /var/lib/apt/lists/*

# a low-privileged user you log in as (password: student)
RUN useradd -m -s /bin/bash student && echo 'student:student' | chpasswd

# Mistake 1: a sudo rule for a program that can run other programs
RUN echo 'student ALL=(root) NOPASSWD: /usr/bin/find' > /etc/sudoers.d/student && chmod 440 /etc/sudoers.d/student

# Mistake 2: a SUID copy of a tool that can read any file
RUN cp /usr/bin/base64 /usr/local/bin/b64 && chmod 4755 /usr/local/bin/b64

# Mistake 3: root runs a world-writable script every minute
RUN printf '#!/bin/bash\nfind /tmp -name "*.tmp" -mmin +60 -delete\n' > /opt/cleanup.sh && chmod 777 /opt/cleanup.sh \
 && echo '* * * * * root /opt/cleanup.sh' > /etc/cron.d/cleanup && chmod 644 /etc/cron.d/cleanup

RUN echo 'FLAG{three_roads_to_root}' > /root/flag.txt && chmod 600 /root/flag.txt
RUN mkdir -p /run/sshd && sed -i 's/#\?PasswordAuthentication .*/PasswordAuthentication yes/' /etc/ssh/sshd_config

COPY start.sh /start.sh
RUN chmod +x /start.sh
EXPOSE 22
CMD ["/start.sh"]

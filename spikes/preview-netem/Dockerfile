FROM mcr.microsoft.com/playwright:v1.65.2-noble
RUN apt-get update && apt-get install -y --no-install-recommends iproute2 iptables ethtool util-linux curl iputils-ping && rm -rf /var/lib/apt/lists/*
WORKDIR /spike
COPY package.json ./
RUN npm install --no-package-lock
COPY sample-app/package.json sample-app/
RUN cd sample-app && npm install --no-package-lock
COPY . .
RUN dd if=/dev/urandom of=web/blob.bin bs=1M count=2 2>/dev/null
RUN chmod +x scripts/*.sh
ENTRYPOINT ["/spike/scripts/entrypoint.sh"]

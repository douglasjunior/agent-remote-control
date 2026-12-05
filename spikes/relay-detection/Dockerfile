# Playwright image plus iproute2 (the peers add a route to the "Internet" network through their NAT router).
FROM mcr.microsoft.com/playwright:v1.65.2-noble
RUN apt-get update -qq && apt-get install -y -qq iproute2 iptables >/dev/null && rm -rf /var/lib/apt/lists/*

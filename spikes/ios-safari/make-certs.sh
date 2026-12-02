#!/bin/sh
# Local CA + wildcard leaf for the nip.io / sslip.io names. The CA is meant to be installed only in the simulator.
set -e
cd "$(dirname "$0")"; mkdir -p certs; cd certs
[ -f ca.pem ] && exit 0
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout ca.key -out ca.pem -days 30 -subj "/CN=ARC spike local CA" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign"
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout leaf.key -out leaf.csr -subj "/CN=arc-spike"
printf "subjectAltName=DNS:*.127.0.0.1.nip.io,DNS:*.127.0.0.1.sslip.io,DNS:127.0.0.1.nip.io\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature\n" > ext.cnf
openssl x509 -req -in leaf.csr -CA ca.pem -CAkey ca.key -CAcreateserial -out leaf.pem -days 30 -extfile ext.cnf

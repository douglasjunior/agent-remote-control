#!/bin/sh
set -eu
/spike/scripts/netns-setup.sh
exec "$@"

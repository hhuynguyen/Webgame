#!/bin/bash
# Runs WorldGuessr's four Node processes; if any one exits, stop the rest so Docker restarts the container.
set -u
node server.js &
node ws/ws.js &
node authServer.js &
node cron.js &
wait -n
echo "[worldguessr] a process exited, stopping container" >&2
kill 0
exit 1

#!/bin/sh
# Called by WebTiles with the username on every login: make sure the player's folders exist.
set -eu
name="$1"
case "$name" in
  *[!A-Za-z0-9]*|"") exit 1 ;;
esac
mkdir -p /data/rcs /data/saves /data/sockets /data/running "/data/morgue/$name" "/data/ttyrecs/$name"
[ -f "/data/rcs/$name.rc" ] || : > "/data/rcs/$name.rc"

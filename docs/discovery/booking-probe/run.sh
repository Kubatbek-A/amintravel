#!/bin/sh
# One run of the probe in a one-off container (1 GB); after the last run the image is removed.
N="$1"
cd /root/booking-probe || exit 1
docker run --rm --name booking-probe --memory 1g --ipc=host -v /root/booking-probe:/work -w /work \
  mcr.microsoft.com/playwright:v1.63.0-noble \
  sh -c "[ -d node_modules/playwright ] || npm i --no-audit --no-fund playwright@1.63.0 >/dev/null 2>&1; node probe.mjs $N" \
  > "run-$N.log" 2>&1
[ "$N" = "3" ] && docker rmi mcr.microsoft.com/playwright:v1.63.0-noble >> "run-$N.log" 2>&1
exit 0

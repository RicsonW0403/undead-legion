# Source before running the Playwright tools on this machine: the Chromium that matches Playwright 1.49.1,
# and system libraries unpacked without root (set SF_LIBROOT to override). To unpack them again:
#   mkdir -p ~/.cache/sword-forging-libroot && apt-get download libnss3 libnspr4 && for d in *.deb; do dpkg -x "$d" ~/.cache/sword-forging-libroot; done
L=${SF_LIBROOT:-$HOME/.cache/sword-forging-libroot}
export CHROME_PATH=${CHROME_PATH:-$HOME/.cache/ms-playwright/chromium-1148/chrome-linux/chrome}
export LD_LIBRARY_PATH=$L/usr/lib/x86_64-linux-gnu:$L/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}

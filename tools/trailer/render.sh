#!/usr/bin/env bash
# Run from the repository root with the local game running on port 5178.
# Requires Playwright Chromium and ffmpeg. Replaces both Three-Heroes exports.
set -eu
mkdir -p promo/frames
node tools/trailer/music.cjs
node tools/trailer/film.cjs
ffmpeg -y -loglevel error -framerate 30 -i promo/frames/%04d.jpg \
  -f s16le -ar 44100 -ac 2 -i promo/frames/audio.pcm \
  -vf 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p' \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:v libx264 -threads 6 -preset fast -crf 17 -c:a aac -b:a 192k \
  -af 'loudnorm=I=-14:TP=-1.5:LRA=9' -ar 48000 -movflags +faststart \
  -metadata title="Undead Legion | Three Heroes" promo/Three-Heroes-1080p.mp4
ffmpeg -y -loglevel error -i promo/Three-Heroes-1080p.mp4 -vf scale=1280:720 \
  -c:v libx264 -preset fast -threads 6 -crf 22 -maxrate 3600k -bufsize 5400k \
  -c:a copy -movflags +faststart promo/Three-Heroes-720p.mp4

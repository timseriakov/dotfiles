#!/opt/homebrew/bin/python3
"""Serve latest uploads from YouTube channels for Glance, without YouTube RSS."""
import calendar
import json
import os
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

HOST = "127.0.0.1"
PORT = int(os.environ.get("GLANCE_YOUTUBE_PORT", "1933"))
CHANNELS = (
    ("UCYeiozh-4QwuC1sjgCmB92w", "DevOps Toolbox"),
    ("UC_NZ6qLS9oJgsMKQhqAkg-w", "Josean Martinez"),
    ("UCo71RUe6DX4w-Vd47rFLXPg", "typecraft"),
    ("UCxa8XPOhu4iA6Lon71TJ0rg", "Ampersand"),
    ("UCYvMQ4fBOX2kwfJ981cZSPg", "proLinux"),
)
MAX_PER_CHANNEL = 4
REFRESH_SECONDS = 20 * 60
YTDLP = "/opt/homebrew/bin/yt-dlp"
if not os.path.exists(YTDLP):
    YTDLP = "yt-dlp"

state_lock = threading.Lock()
channel_cache = {}
state = {"videos": [], "updating": True}


def parse_timestamp(info):
    ts = info.get("timestamp")
    if isinstance(ts, (int, float)):
        return int(ts)
    date = info.get("upload_date")
    if isinstance(date, str) and len(date) == 8 and date.isdigit():
        return calendar.timegm(time.strptime(date, "%Y%m%d"))
    return 0


def fetch_channel(item):
    channel_id, fallback_name = item
    cmd = [
        YTDLP, "--no-warnings", "--no-update", "--ignore-errors",
        "--playlist-end", str(MAX_PER_CHANNEL), "--dump-json",
        f"https://www.youtube.com/channel/{channel_id}/videos",
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=35, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return channel_id, None
    videos = []
    for line in result.stdout.splitlines():
        try:
            info = json.loads(line)
        except json.JSONDecodeError:
            continue
        video_id = info.get("id")
        title = info.get("title")
        if not isinstance(video_id, str) or not isinstance(title, str):
            continue
        thumbs = info.get("thumbnails") or []
        thumb = ""
        if isinstance(thumbs, list):
            for candidate in reversed(thumbs):
                if isinstance(candidate, dict) and candidate.get("url"):
                    thumb = candidate["url"]
                    break
        videos.append({
            "title": title,
            "url": f"https://www.youtube.com/watch?v={video_id}",
            "thumbnailUrl": thumb or f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
            "author": info.get("channel") or info.get("uploader") or fallback_name,
            "authorUrl": info.get("channel_url") or f"https://www.youtube.com/channel/{channel_id}",
            "_ts": parse_timestamp(info),
        })
    return channel_id, videos or None


def refresh():
    try:
        with state_lock:
            state["updating"] = True
        with ThreadPoolExecutor(max_workers=len(CHANNELS)) as executor:
            results = list(executor.map(fetch_channel, CHANNELS))
        succeeded = 0
        for channel_id, videos in results:
            if videos:
                channel_cache[channel_id] = videos
                succeeded += 1
        combined = []
        for channel_id, _ in CHANNELS:
            combined.extend(channel_cache.get(channel_id, []))
        combined.sort(key=lambda video: video["_ts"], reverse=True)
        with state_lock:
            if combined:
                state["videos"] = combined[:30]
        return succeeded
    except Exception:
        return 0
    finally:
        with state_lock:
            state["updating"] = False


def refresh_loop():
    while True:
        succeeded = refresh()
        time.sleep(REFRESH_SECONDS if succeeded else 120)


def time_ago(timestamp):
    age = max(0, int(time.time() - timestamp))
    if age >= 86400:
        return f"{age // 86400}d"
    if age >= 3600:
        return f"{age // 3600}h"
    if age >= 60:
        return f"{age // 60}m"
    return "now"


def public_video(video):
    return {
        "title": video["title"],
        "url": video["url"],
        "thumbnailUrl": video["thumbnailUrl"],
        "author": video["author"],
        "authorUrl": video["authorUrl"],
        "timeAgo": time_ago(video["_ts"]),
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "glance-youtube"

    def log_message(self, fmt, *args):
        pass

    def _send(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlsplit(self.path).path != "/videos":
            self._send(404, {"error": "not found"})
            return
        with state_lock:
            videos = [public_video(video) for video in state["videos"]]
            updating = state["updating"]
        self._send(200, {"videos": videos, "updating": updating})


def main():
    threading.Thread(target=refresh_loop, daemon=True).start()
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()

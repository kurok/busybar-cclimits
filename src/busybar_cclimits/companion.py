"""Serve the native app's status line projection on an opt-in local address."""

from __future__ import annotations

import hmac
import json
import math
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
from typing import Any

from . import limits

TOKEN_ENV = "BUSYBAR_CCLIMITS_COMPANION_TOKEN"
TOKEN_HEADER = "X-Busy-Token"
ROUTE = "/v1/limits"
LOCAL_NETWORKS = tuple(
    IPv4Network(network)
    for network in (
        "10.0.0.0/8",
        "127.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
    )
)


def snapshot(feed_path: Path, now: float) -> dict[str, Any]:
    stored = limits.read_raw(feed_path).get(limits.STATUSLINE_WINDOWS)
    raw = stored if isinstance(stored, dict) else {}
    projected: dict[str, Any] = {"version": 1}
    for name in limits.NATIVE_WINDOWS:
        projected[name] = None
        try:
            window = limits.Window.parse(raw.get(name))
        except (OverflowError, ValueError):
            continue
        if window is not None and math.isfinite(window.used):
            current = window.at(now)
            projected[name] = {
                "used_percentage": min(current.used, 100),
                "resets_at": current.resets_at,
            }
    return projected


def companion_server(host: str, port: int, feed_path: Path, token: str) -> ThreadingHTTPServer:
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise ValueError(f"set {TOKEN_ENV} to a token from secrets.token_urlsafe(32)")
    try:
        address = IPv4Address(host)
    except ValueError:
        raise ValueError("--bind must be a private IPv4 or loopback address") from None
    if not any(address in network for network in LOCAL_NETWORKS):
        raise ValueError("--bind must be a private IPv4 or loopback address")
    expected = token.encode("ascii")

    class Handler(BaseHTTPRequestHandler):
        def setup(self) -> None:
            self.request.settimeout(5)
            super().setup()

        def log_message(self, format: str, *args: Any) -> None:
            pass  # Do not log client addresses, paths or headers.

        def do_GET(self) -> None:
            if self.path != ROUTE:
                self.send_error(404)
                return
            supplied = self.headers.get(TOKEN_HEADER, "").encode("latin-1")
            if not hmac.compare_digest(supplied, expected):
                self.send_error(401)
                return
            payload = json.dumps(snapshot(feed_path, time.time()), allow_nan=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

    return ThreadingHTTPServer((host, port), Handler)

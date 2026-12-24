"""Gate the vision server when it is reachable from the network.

CORS constrains browsers, not `curl`. Once this server binds to anything other
than loopback, every endpoint it serves — a live camera feed, the enrolled face
data, the configured Gemini key — is readable by anything on the same Wi-Fi. So
off loopback we require a shared token.

Requests arriving from this machine never need one, which keeps a normal local
setup working exactly as before.
"""

from __future__ import annotations

import os
import secrets
from typing import Optional

from flask import Flask, jsonify, request

#: Set by configure_access(), or from the environment at import time.
ACCESS_TOKEN: Optional[str] = os.environ.get("NETRASENSE_TOKEN", "").strip() or None

#: Only true when we are serving somewhere other than loopback.
REQUIRE_TOKEN = False

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})

#: The app probes this to find the server, so it stays reachable.
OPEN_PATHS = frozenset({"/api/health"})

HEADER_NAME = "X-NetraSense-Token"


def is_loopback_client() -> bool:
    return (request.remote_addr or "") in LOOPBACK_HOSTS


def _supplied_token() -> str:
    # The query form exists because an <img src> cannot set a header, and that
    # is how /video_feed is consumed.
    return (request.headers.get(HEADER_NAME) or request.args.get("token") or "").strip()


def install_access_control(app: Flask) -> None:
    """Refuse unauthenticated requests from off-machine once the gate is on."""

    @app.before_request
    def _check_access_token():
        if not REQUIRE_TOKEN or request.method == "OPTIONS":
            return None
        if request.path in OPEN_PATHS or is_loopback_client():
            return None

        supplied = _supplied_token()
        # compare_digest keeps the comparison from leaking the token by timing.
        if supplied and ACCESS_TOKEN and secrets.compare_digest(supplied, ACCESS_TOKEN):
            return None
        return jsonify({"error": "missing or invalid access token"}), 401


def configure_access(*, host: str, insecure: bool = False) -> None:
    """Decide whether this run needs a token, and tell the operator how to use it."""
    global ACCESS_TOKEN, REQUIRE_TOKEN

    if host in LOOPBACK_HOSTS:
        REQUIRE_TOKEN = False
        print("Reachable from this machine only. Pass --host 0.0.0.0 to allow other devices.")
        return

    if insecure:
        REQUIRE_TOKEN = False
        print(
            "\n!! --insecure: serving on the network with no access token.\n"
            "!! Anyone who can reach this port can watch the camera feed and read\n"
            "!! the enrolled face data. Only do this on a network you trust.\n"
        )
        return

    if not ACCESS_TOKEN:
        ACCESS_TOKEN = secrets.token_urlsafe(24)
        print("\nGenerated an access token for this run.")
        print("Set NETRASENSE_TOKEN to keep the same one between restarts.")

    REQUIRE_TOKEN = True
    print(f"\nAccess token: {ACCESS_TOKEN}")
    print(f"Send it as the {HEADER_NAME} header, or ?token=... on a URL.")
    print("Requests from this machine do not need it.\n")

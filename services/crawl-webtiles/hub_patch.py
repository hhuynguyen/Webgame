"""Webgame Hub integration for the WebTiles server.

Installed into webtiles/ at image build and hooked into server.py right after the
tornado Application is created (see the Dockerfile). It adds:

* Cross-origin isolation headers, so WebTiles can be embedded in the hub, whose pages
  send `Cross-Origin-Embedder-Policy: require-corp`.
* `/hub-sso?token=...`: single sign-on. The hub signs a short-lived HS256 JWT with the
  secret shared through HUB_SSO_SECRET; this handler verifies it, finds or creates the
  WebTiles account linked to that hub user, sets the WebTiles `login` cookie and
  redirects to the lobby, where the stock client logs in with that cookie.
"""

import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import sqlite3
import time
import urllib.parse

import tornado.web

from webtiles import auth, config, userdb

SSO_AUDIENCE = "webgame-sso"
SSO_MAX_TTL = 300  # seconds; the hub issues 60s tokens
NAME_MAX = 20
LINK_DB = os.environ.get("HUB_SSO_LINK_DB", "/data/hub_sso.db3")

_used_jti = {}  # jti -> exp, so a token works once


class HubHeadersTransform(tornado.web.OutputTransform):
    def transform_first_chunk(self, status_code, headers, chunk, finishing):
        headers["Cross-Origin-Embedder-Policy"] = "require-corp"
        headers["Cross-Origin-Resource-Policy"] = "cross-origin"
        return super().transform_first_chunk(status_code, headers, chunk, finishing)


def _b64url_decode(part):
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def verify_token(token, secret):
    """Returns the claims of a valid hub SSO token, or None."""
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        header = json.loads(_b64url_decode(header_b64))
        if header.get("alg") != "HS256":
            return None
        expected = hmac.new(secret.encode(), (header_b64 + "." + payload_b64).encode(),
                            hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64url_decode(sig_b64)):
            return None
        claims = json.loads(_b64url_decode(payload_b64))
    except (ValueError, TypeError, UnicodeDecodeError):
        return None
    now = time.time()
    exp = claims.get("exp")
    if (claims.get("aud") != SSO_AUDIENCE or not isinstance(exp, (int, float))
            or exp < now or exp > now + SSO_MAX_TTL):
        return None
    jti = claims.get("jti")
    if not isinstance(jti, str) or jti in _used_jti:
        return None
    for old in [k for k, v in _used_jti.items() if v < now]:
        del _used_jti[old]
    _used_jti[jti] = exp
    if not isinstance(claims.get("sub"), str) or not isinstance(claims.get("name"), str):
        return None
    return claims


def _link_db():
    db = sqlite3.connect(LINK_DB)
    db.execute("""CREATE TABLE IF NOT EXISTS hub_links (
                    hub_user_id TEXT PRIMARY KEY,
                    crawl_username TEXT NOT NULL UNIQUE COLLATE NOCASE)""")
    return db


def _base_name(hub_name):
    name = re.sub(r"[^A-Za-z0-9]", "", hub_name)[:NAME_MAX]
    return name if len(name) >= 3 else ("hub" + name)[:NAME_MAX]


def _create_crawl_user(username):
    query = """INSERT INTO dglusers (username, email, password, flags, env)
               VALUES (?, '', ?, 0, '')"""
    with userdb.user_db as db:
        db.execute(query, (username, userdb.encrypt_pw(secrets.token_urlsafe(24))))


def account_for(hub_user_id, hub_name):
    """The WebTiles username linked to a hub user, creating the account on first use.

    An existing WebTiles account is never taken over: if the hub name is already used
    by an unlinked account, a numbered variant is created instead.
    """
    db = _link_db()
    try:
        row = db.execute("SELECT crawl_username FROM hub_links WHERE hub_user_id = ?",
                         (hub_user_id,)).fetchone()
        if row and userdb.get_user_info(row[0]):
            return row[0]
        base = _base_name(hub_name)
        for n in range(0, 1000):
            suffix = "" if n == 0 else str(n + 1)
            candidate = base[:NAME_MAX - len(suffix)] + suffix
            if not config.check_name(candidate) or userdb.get_user_info(candidate):
                continue
            taken = db.execute("SELECT 1 FROM hub_links WHERE crawl_username = ?",
                               (candidate,)).fetchone()
            if taken:
                continue
            _create_crawl_user(candidate)
            with db:
                db.execute("INSERT OR REPLACE INTO hub_links VALUES (?, ?)",
                           (hub_user_id, candidate))
            logging.info("hub-sso: created WebTiles account %s for hub user %s",
                         candidate, hub_user_id)
            return candidate
        return None
    finally:
        db.close()


class HubSsoHandler(tornado.web.RequestHandler):
    def get(self):
        secret = os.environ.get("HUB_SSO_SECRET", "")
        if len(secret) < 32:
            raise tornado.web.HTTPError(404)
        claims = verify_token(self.get_query_argument("token", ""), secret)
        if not claims:
            logging.warning("hub-sso: rejected token from %s", self.request.remote_ip)
            self.redirect("/")
            return
        username = account_for(claims["sub"], claims["name"])
        info = userdb.get_user_info(username) if username else None
        if not info or userdb.dgl_is_banned(info.flags):
            self.redirect("/")
            return
        cookie = auth.log_in_as_user(self, username)
        secure = (self.request.protocol == "https"
                  or self.request.headers.get("x-forwarded-proto") == "https")
        extra = {"samesite": "None", "secure": True} if secure else {}
        # The stock client reads it through jquery.cookie, which URI-decodes the value, so
        # store it encoded (as the client itself does); also give it a lifetime, and
        # SameSite=None over https for the hub's iframe.
        self.set_cookie("login", urllib.parse.quote(cookie, safe=""),
                        expires_days=config.get("login_token_lifetime"), **extra)
        self.set_header("Cache-Control", "no-store")
        self.redirect("/")


def install(application):
    application.add_transform(HubHeadersTransform)
    application.add_handlers(r".*", [(r"/hub-sso", HubSsoHandler)])

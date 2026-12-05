
# ---------------------------------------------------------------------------
# Webgame Hub overrides (appended to the stock webserver/config.py at build).
# ---------------------------------------------------------------------------
bind_address = ""
bind_port = int(os.environ.get("CRAWL_PORT", "8080"))
password_db = "/data/passwd.db3"
settings_db = "/data/user_settings.db3"
dgl_status_file = "/data/status"
init_player_program = "/usr/local/bin/crawl-init-player"
game_data_no_cache = False
max_connections = int(os.environ.get("CRAWL_MAX_CONNECTIONS", "100"))
# Public URL of the hub, shown as the lobby link inside WebTiles.
lobby_url = os.environ.get("HUB_URL") or None

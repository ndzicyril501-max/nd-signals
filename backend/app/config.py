import os

BYBIT_BASE = "https://api.bybit.com"
EXCHANGE = "Bybit"  # USDT-margined perpetual futures (Bybit "linear" category)

# ---- Strategy settings (spec section 1) -- change only together with the spec ----
MIN_24H_VOLUME_USD = 3_000_000
IMPULSIVE_MOVE_PCT = 10          # label only, never a filter
OB_SWING_LENGTH = 50
ATR_PERIOD = 200
KLINE_LIMIT = 300
SL_ATR_MULT = 0.5
OB_FIB_RATIO = 0.5
FIB_LEVELS = [0.5, 0.618, 0.705, 0.79]   # display only
TP1_PCT = 0.3
TP2_PCT = 0.6
MIN_ALERT_SCORE = 9
NEAR_ENTRY_PCT = 5
AT_ENTRY_TOL_PCT = 0.15

# Bybit kline interval code -> display label. Each is scanned independently.
TIMEFRAMES = [("60", "1H"), ("240", "4H"), ("D", "1D")]

# ---- Operational (not strategy) ----
UNIVERSE_REFRESH_SEC = 5 * 60    # universe is recomputed from 24h tickers every 5 min
SCAN_INTERVAL_SEC = 5 * 60       # scan cadence (in-process scheduler and standalone loop)
# Run the scan schedule inside the API process (see app/main.py). Set to 0
# to rely only on an external cron hitting /internal/run-scan-now.
INTERNAL_SCHEDULER = os.environ.get("INTERNAL_SCHEDULER", "1") == "1"
SCAN_WORKERS = 4                 # parallel kline fetches per scan
SCAN_REQUEST_DELAY_SEC = 0.05    # per-worker pause between kline requests

DATABASE_PATH = os.environ.get("DATABASE_PATH", "scanner.db")
API_KEY = os.environ.get("API_KEY", "")
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"

# The mobile app never needed CORS (not a browser). The web/PWA build does --
# comma-separated list of allowed origins, e.g. "https://user.github.io".
CORS_ORIGINS = [o.strip() for o in os.environ.get("CORS_ORIGINS", "https://ndzicyril501-max.github.io").split(",") if o.strip()]

# Web Push (desktop PWA) -- separate from Expo push above since
# expo-notifications does not support the web platform at all. Generate a
# pair with `py_vapid`'s Vapid().generate_keys(); the private key is a
# secret (server-side signing only), the public key is safe to expose and
# gets baked into the web build as EXPO_PUBLIC_VAPID_PUBLIC_KEY.
VAPID_PRIVATE_KEY_PEM = os.environ.get("VAPID_PRIVATE_KEY_PEM", "")
VAPID_PUBLIC_KEY = os.environ.get("VAPID_PUBLIC_KEY", "")
VAPID_CLAIM_EMAIL = os.environ.get("VAPID_CLAIM_EMAIL", "mailto:admin@ndgroup.example")

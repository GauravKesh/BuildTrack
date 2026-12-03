from pathlib import Path
from typing import List, Literal, Optional
from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
import json


_PLACEHOLDER_SECRET_KEY = "change-me-to-a-secure-random-secret-key-in-production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    APP_NAME: str = "Dashboard for Real-Time Monitoring of Construction Projects"
    APP_ENV: str = "development"
    DEBUG: bool = False
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    ROOT_PATH: str = ""
    FORWARDED_ALLOW_IPS: str = "*"
    CORS_ORIGINS: List[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://localhost:5173",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:5173",
        ]
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v):
        if isinstance(v, str):
            if v.startswith("["):
                try:
                    return json.loads(v)
                except Exception:
                    pass
            return [i.strip() for i in v.split(",") if i.strip()]
        return v

    # Security & Authentication
    SECRET_KEY: str = _PLACEHOLDER_SECRET_KEY
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # PostgreSQL Database
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str = "gaurav"
    POSTGRES_PASSWORD: str = ""
    POSTGRES_DB: str = "construction_db"
    DATABASE_URL: Optional[str] = None
    DATABASE_SYNC_URL: Optional[str] = None
    DB_POOL_SIZE: int = 20
    DB_MAX_OVERFLOW: int = 10
    DB_ECHO: bool = False

    @property
    def async_database_url(self) -> str:
        if self.DATABASE_URL:
            return self.DATABASE_URL
        pwd = f":{self.POSTGRES_PASSWORD}" if self.POSTGRES_PASSWORD else ""
        return f"postgresql+asyncpg://{self.POSTGRES_USER}{pwd}@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"

    @property
    def sync_database_url(self) -> str:
        if self.DATABASE_SYNC_URL:
            return self.DATABASE_SYNC_URL
        pwd = f":{self.POSTGRES_PASSWORD}" if self.POSTGRES_PASSWORD else ""
        return f"postgresql://{self.POSTGRES_USER}{pwd}@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"

    # MongoDB
    MONGO_URI: str = "mongodb://localhost:27017"
    MONGO_DB: str = "construction_mongo"
    MONGO_MAX_POOL_SIZE: int = 50
    MONGO_MIN_POOL_SIZE: int = 10

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # MQTT
    MQTT_BROKER_HOST: str = "localhost"
    MQTT_BROKER_PORT: int = 1883
    MQTT_USERNAME: Optional[str] = None
    MQTT_PASSWORD: Optional[str] = None
    MQTT_TOPIC_SUB: str = "sites/+/sensors/#"
    MQTT_KEEPALIVE: int = 60
    # Addresses that field devices should use (the server itself may reach the broker
    # via "localhost"); shown in the UI's device connection instructions.
    MQTT_PUBLIC_HOST: Optional[str] = None
    PUBLIC_API_BASE_URL: Optional[str] = None

    # Storage Abstraction
    STORAGE_BACKEND: Literal["local", "s3"] = "local"
    STORAGE_LOCAL_PATH: str = "./data/storage"
    S3_ENDPOINT_URL: Optional[str] = None
    S3_ACCESS_KEY: Optional[str] = None
    S3_SECRET_KEY: Optional[str] = None
    S3_BUCKET_NAME: str = "construction-assets"
    S3_REGION: str = "us-east-1"
    STORAGE_SIGNED_URL_EXPIRE_SECONDS: int = 900  # 15 minutes

    # Feature Flags & Modes
    FEATURE_TIMESCALE: bool = False
    FEATURE_POSTGIS: bool = False
    CV_MODE: Literal["mock", "yolo"] = "yolo"
    CV_MODEL_PATH: str = "./data/models/construction_ppe.pt"
    # construction_ppe.pt includes all 17 classes (workers, hardhats, vests, gloves, boots, excavators, dump trucks, loaders)
    CV_MODEL_PATHS: Optional[str] = "./data/models/construction_ppe.pt"
    CV_CONFIDENCE_THRESHOLD: float = 0.35
    # Native YOLO inference size: 384 gives ~19ms (52 FPS) on CPU with zero accuracy degradation
    CV_INPUT_SIZE: int = 384
    CV_INFERENCE_FPS: int = 2
    # Where camera URLs of the form "/videos/<file>" are found on disk (the browser
    # serves the same files via frontend/public/videos). Defaults to <repo>/videos.
    LOCAL_VIDEO_DIR: Optional[str] = None
    # Minimum seconds between PPE-violation alerts from the same camera. Every frame's
    # detection is still recorded; this only stops one ongoing violation raising an
    # alert per frame.
    PPE_ALERT_COOLDOWN_SECONDS: int = 300
    # Minimum seconds between machinery proximity hazard alerts from the same camera
    MACHINERY_ALERT_COOLDOWN_SECONDS: int = 180
    # Distance in pixels between worker box and machinery box to trigger proximity hazard
    MACHINERY_PROXIMITY_MARGIN_PX: float = 60.0
    # True metric proximity threshold in physical meters
    MACHINERY_PROXIMITY_METERS: float = 3.5
    # Tracking and Temporal Debounce Reliability
    CV_TRACKING_ENABLED: bool = True
    CV_TEMPORAL_DEBOUNCE_ENABLED: bool = True
    CV_MIN_VIOLATION_FRAMES: int = 3
    CV_VOTING_WINDOW_FRAMES: int = 5
    # Telemetry Signal Conditioning
    TELEMETRY_EMA_ENABLED: bool = True
    TELEMETRY_EMA_ALPHA: float = 0.35
    TELEMETRY_RATE_OF_RISE_ENABLED: bool = True
    TELEMETRY_RATE_OF_RISE_THRESHOLD: float = 12.0
    # Camera frames are pulled and served at this rate for live viewing; PPE detection
    # runs on a subset of them at the camera's own analysis rate (Camera.fps).
    CAMERA_VIEW_FPS: int = 10
    CAMERA_VIEW_MAX_WIDTH: int = 1280
    # Local recording of every connected camera: rolling MP4 segments under
    # <STORAGE_LOCAL_PATH>/recordings/<camera_id>/, deleted after the retention period.
    CAMERA_RECORDING_ENABLED: bool = True
    CAMERA_RECORDING_FPS: int = 5
    CAMERA_RECORDING_SEGMENT_SECONDS: int = 300
    CAMERA_RECORDING_RETENTION_HOURS: int = 24
    # Pull-based sensors: poll interval for plain JSON endpoints (SSE streams push)
    SENSOR_SOURCE_POLL_SECONDS: float = 2.0
    # Real-time statistical anomaly detection per sensor (rolling z-score)
    ANOMALY_DETECTION_ENABLED: bool = True
    ANOMALY_WINDOW: int = 60
    ANOMALY_MIN_SAMPLES: int = 20
    ANOMALY_Z_THRESHOLD: float = 4.0
    ANOMALY_COOLDOWN_SECONDS: int = 300
    # Cross-event correlation (e.g. gas threshold + PPE violation in one zone)
    CORRELATION_WINDOW_SECONDS: int = 300
    CORRELATION_COOLDOWN_SECONDS: int = 900
    # Camera audio analysis. Levels are dBFS + AUDIO_DB_OFFSET: an uncalibrated estimate
    # of sound pressure level (calibrate per microphone for real measurements).
    AUDIO_ANALYSIS_ENABLED: bool = True
    AUDIO_SAMPLE_RATE: int = 16000
    AUDIO_DB_OFFSET: float = 100.0
    AUDIO_IMPULSE_DB: float = 20.0          # peak this far above the rolling level = impulse event
    AUDIO_EVENT_COOLDOWN_SECONDS: int = 60
    # Video security analytics (no ML model needed): motion during secured hours and tampering
    SECURITY_ANALYSIS_ENABLED: bool = True
    SECURITY_HOURS: str = "19:00-07:00"     # local time window when motion means intrusion; "" disables
    SECURITY_TIMEZONE: str = "UTC"
    SECURITY_MOTION_THRESHOLD: float = 0.02  # fraction of the frame that changed
    SECURITY_CONSECUTIVE_SAMPLES: int = 3
    SECURITY_ALERT_COOLDOWN_SECONDS: int = 600
    # How often the video handler re-reads the camera registry to start/stop workers
    CAMERA_SYNC_SECONDS: int = 10

    @property
    def local_video_dir(self) -> Path:
        if self.LOCAL_VIDEO_DIR:
            return Path(self.LOCAL_VIDEO_DIR).expanduser().resolve()
        return Path(__file__).resolve().parents[3] / "videos"

    # Shared secret for device ingestion over HTTP (X-API-Key on /telemetry/ingest).
    INGEST_API_KEY: Optional[str] = "buildtrack_ingest_secret_key_2026"

    # Notifications
    NOTIFY_PROVIDER_EMAIL: str = "console"
    NOTIFY_PROVIDER_SMS: str = "console"
    NOTIFY_PROVIDER_PUSH: str = "console"

    # SMTP Settings
    SMTP_HOST: Optional[str] = "localhost"
    SMTP_PORT: int = 587
    SMTP_USER: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    SMTP_FROM_EMAIL: str = "alerts@buildtrack.com"

    # Twilio SMS
    TWILIO_ACCOUNT_SID: Optional[str] = None
    TWILIO_AUTH_TOKEN: Optional[str] = None
    TWILIO_FROM_NUMBER: Optional[str] = None

    # FCM
    FCM_SERVER_KEY: Optional[str] = None
    FCM_PROJECT_ID: Optional[str] = None

    # Workers & Logging
    RUN_EMBEDDED_WORKERS: bool = False
    LOG_LEVEL: str = "INFO"

    # AI Assistant (Gemini)
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    @model_validator(mode="after")
    def _require_real_secret_outside_dev(self):
        # SECRET_KEY signs JWTs and storage download URLs; a known value means forgeable tokens.
        if self.APP_ENV not in ("development", "test"):
            if self.SECRET_KEY == _PLACEHOLDER_SECRET_KEY or len(self.SECRET_KEY) < 32:
                raise ValueError(
                    "SECRET_KEY must be set to a random value of at least 32 characters "
                    f"when APP_ENV={self.APP_ENV!r}"
                )
        return self


settings = Settings()

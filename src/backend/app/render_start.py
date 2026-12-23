import os
import subprocess
import sys


def main() -> None:
    if not os.environ.get("MIGRATION_DATABASE_URL", "").strip():
        raise SystemExit("MIGRATION_DATABASE_URL is required for Render startup migrations.")

    print("Running database migrations to Alembic head.", flush=True)
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    print("Database migrations complete.", flush=True)
    os.environ.pop("MIGRATION_DATABASE_URL", None)

    os.execvp(
        "uvicorn",
        [
            "uvicorn",
            "app.main:app",
            "--host",
            "0.0.0.0",
            "--port",
            os.environ.get("PORT", "10000"),
            "--proxy-headers",
            "--forwarded-allow-ips=*",
        ],
    )


if __name__ == "__main__":
    main()

FROM node:22-alpine AS frontend
WORKDIR /source
COPY package.json package-lock.json ./
RUN npm ci
COPY src/frontend/ src/frontend/
ARG VITE_RECORD_LIVE_TRANSCRIPTION_ENABLED=true
ARG VITE_RECORD_TRANSCRIPTION_PATH
RUN VITE_API_URL=same-origin npm run build

FROM python:3.12-slim AS app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/src/backend
COPY src/backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY src/backend/app/ app/
COPY src/backend/migrations/ migrations/
COPY src/backend/alembic.ini ./
COPY --from=frontend /source/src/frontend/dist/ /app/frontend-dist/
RUN groupadd --gid 10001 aura && useradd --uid 10001 --gid aura --no-create-home aura && chown -R aura:aura /app
USER aura
EXPOSE 10000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000} --proxy-headers --forwarded-allow-ips='*'"]

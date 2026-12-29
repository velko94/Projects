FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

RUN apt-get update \
    && apt-get install -y --no-install-recommends cron \
    && rm -rf /var/lib/apt/lists/*

COPY . .

RUN echo '*/5 * * * * root cd /app && /usr/local/bin/python -c "from watchdog import run_watchdog; run_watchdog()" >> /var/log/ravna-watchdog.log 2>&1' > /etc/cron.d/ravna-watchdog \
    && chmod 0644 /etc/cron.d/ravna-watchdog \
    && touch /var/log/ravna-watchdog.log

CMD ["sh", "-c", "printenv | grep -E '^(NTFY_|DB_|DATABASE_|POSTGRES_|IRRIGATION_)' >> /etc/environment && service cron start && exec uvicorn main:app --host 0.0.0.0 --port 8000"]
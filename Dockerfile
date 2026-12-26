FROM python:3.11-slim

WORKDIR /app

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir --default-timeout=1000 --retries=10 -r /app/backend/requirements.txt


COPY artifacts /app/artifacts
COPY backend /app/backend
COPY frontend/dist /app/frontend/dist

ENV PYTHONPATH=/app/backend
ENV ARTIFACTS_DIR=/app/artifacts

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

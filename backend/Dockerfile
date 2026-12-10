FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ENVIRONMENT=production \
    DEBUG=false \
    API_V1_PREFIX=/api/v1 \
    PORT=7860 \
    BACKEND_CORS_ORIGINS="https://weatheriq.vercel.app" \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    NUMEXPR_NUM_THREADS=1 \
    XGBOOST_NUM_THREADS=1 \
    LOKY_MAX_CPU_COUNT=1 \
    MALLOC_ARENA_MAX=2

# libgomp1 is required by XGBoost and scikit-learn OpenMP CPU threads on Debian slim images.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user
WORKDIR /app

COPY --chown=user:user requirements-ml-inference.txt ./requirements-ml-inference.txt

# Install only FastAPI runtime + CPU-only ML inference dependencies (no training/plot libs, no pytest, no psycopg).
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir \
        "fastapi>=0.115.0,<1.0.0" \
        "uvicorn[standard]>=0.32.0,<1.0.0" \
        "pydantic>=2.9.0,<3.0.0" \
        "pydantic-settings>=2.6.0,<3.0.0" \
        "httpx>=0.27.0,<1.0.0" \
        "python-dotenv>=1.0.1,<2.0.0" \
        "sqlalchemy>=2.0.35,<3.0.0" \
        -r requirements-ml-inference.txt

# Copy only required ML service modules, serialized models, and ERA5 backtest CSV (exclude DB, tests, .env).
COPY --chown=user:user app/__init__.py ./app/__init__.py
COPY --chown=user:user app/ml_main.py ./app/ml_main.py
COPY --chown=user:user app/core ./app/core
COPY --chown=user:user app/schemas/__init__.py ./app/schemas/__init__.py
COPY --chown=user:user app/schemas/health.py ./app/schemas/health.py
COPY --chown=user:user app/schemas/weather.py ./app/schemas/weather.py
COPY --chown=user:user app/schemas/weather_record.py ./app/schemas/weather_record.py
COPY --chown=user:user app/schemas/ml.py ./app/schemas/ml.py
COPY --chown=user:user app/ml/__init__.py ./app/ml/__init__.py
COPY --chown=user:user app/ml/data_loader.py ./app/ml/data_loader.py
COPY --chown=user:user app/ml/features.py ./app/ml/features.py
COPY --chown=user:user app/ml/preprocessing.py ./app/ml/preprocessing.py
COPY --chown=user:user app/ml/predict.py ./app/ml/predict.py
COPY --chown=user:user app/ml/router.py ./app/ml/router.py
COPY --chown=user:user app/ml/models ./app/ml/models
COPY --chown=user:user app/ml/data ./app/ml/data

USER user
EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=10s --start-period=25s --retries=3 \
    CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '7860') + '/api/v1/health', timeout=5)"]

# Single worker keeps all 6 cached .joblib models loaded once in RAM.
CMD ["sh", "-c", "uvicorn app.ml_main:app --host 0.0.0.0 --port ${PORT:-7860} --workers 1"]

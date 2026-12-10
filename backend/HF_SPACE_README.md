---
title: WeatherIQ ML Inference API
emoji: 🌦️
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# WeatherIQ ML Inference Service (Hugging Face Spaces)

Dedicated CPU-only FastAPI ML inference container (`app.ml_main:app`) for **Chennai, India** next-day temperature (`XGBoost` + `Random Forest`) and rain-occurrence probability (`XGBoost Classifier` + `Random Forest`) predictions.

This container runs **independently of Supabase** (`DATABASE_URL` is not required by `app.ml_main:app`) and keeps the existing Vercel frontend/backend untouched.

## Required Hugging Face Space Configuration

In **Space Settings → Variables and secrets**:

- **Variable** `BACKEND_CORS_ORIGINS`: `https://weatheriq.vercel.app`
- **Variable** `ENVIRONMENT`: `production`
- **Variable** `DEBUG`: `false`
- **Variable** `API_V1_PREFIX`: `/api/v1`
- *(Optional)* **Variable** `BACKEND_CORS_ORIGIN_REGEX`: `https://.*\.vercel\.app` *(only if Vercel preview deployments need access)*

> **Security:** Never put `.env` files, API tokens, or Supabase credentials (`DATABASE_URL`) into the Space repository or `Dockerfile`. If you ever unify `weather_records` onto this Space later, add `DATABASE_URL` strictly under **Space Settings → Secrets**, never as a public Variable.

## Git LFS Setup (Required for Model Artifacts > 10 MB)

Hugging Face Hub rejects direct Git pushes containing files larger than `10 MB` (such as `app/ml/models/rain_reg_rf.joblib` at `13.9 MB`) unless tracked with **Git LFS**:

```bash
# Inside your local Hugging Face Space clone (populated from backend/)
git lfs install
git lfs track "app/ml/models/*.joblib"
git add .gitattributes
```

Verify tracked LFS files before pushing to Hugging Face:

```bash
git lfs ls-files
```

## Endpoints Exposed on Port `7860`

- `GET /api/v1/health` (and `GET /health`) — ML service readiness & model-cache status
- `GET /api/v1/ml/status` — Hardware, domain scope (`Chennai, India`), and disclaimer
- `GET /api/v1/ml/models` — Model architectures, hyperparameters, and `34` causal features
- `GET /api/v1/ml/metrics` — Validation tuning and `2024–2025` holdout metrics (`MAE`, `RMSE`, `R²`, `Precision`, `Recall`, `F1`, `ROC-AUC`)
- `POST /api/v1/ml/predict/temperature` — Next-day mean temperature prediction (Chennai-only; `422` for other cities)
- `POST /api/v1/ml/predict/rainfall` — Next-day rain probability (`>= 1.0 mm`) & experimental rainfall amount

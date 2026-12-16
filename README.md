# Credit Risk Assessment — ML App

An interactive frontend + FastAPI backend for your credit-risk model. The FastAPI
app serves **both** the prediction API and the static UI, so Render only needs a
single web service.

## Project structure

```
credit-risk-app/
├── main.py               # FastAPI app (serves UI + /predict API)
├── requirements.txt      # Python dependencies
├── render.yaml           # Render Blueprint (runtime config)
├── credit_risk_model.pkl # ← your trained model (add this)
├── best_threshold.pkl    # ← your tuned threshold (add this)
└── static/
    ├── index.html        # UI markup
    ├── styles.css        # Design system & animations
    └── app.js            # Form logic, fetch calls, result animations
```

## Endpoints

| Method | Path       | Description                                    |
| ------ | ---------- | ---------------------------------------------- |
| GET    | `/`        | Serves the web UI (`static/index.html`)        |
| GET    | `/health`  | Health check (`{"message": "Credit risk API is running"}`) |
| POST   | `/predict` | Scores a loan application (JSON body)          |

## Run locally

```bash
pip install -r requirements.txt

# place your pickles in the project root:
#   credit_risk_model.pkl
#   best_threshold.pkl

# --reload-exclude .venv keeps the reloader from watching site-packages
# (otherwise pip installs trigger endless restart loops)
uvicorn main:app --reload --reload-exclude .venv
```

Open **http://127.0.0.1:8000** — the UI and API run on the same origin, so no
CORS configuration is needed for the frontend.

If you prefer serving the frontend separately (e.g. opening `static/index.html`
directly during development), set `API_BASE` at the top of `static/app.js` to
your API origin:

```js
const API_BASE = "http://127.0.0.1:8000";
```

## Deploy on Render

### Option A — Blueprint (recommended)

1. Push this folder to a Git repository **including** `credit_risk_model.pkl`
   and `best_threshold.pkl` (if they're under GitHub's 100 MB file limit).
2. In Render: **New → Blueprint**, connect the repo.
3. Render reads `render.yaml` and creates the web service automatically.

### Option B — Dashboard

1. Render: **New → Web Service**, connect the repo (or use a Docker image).
2. **Runtime:** Python
3. **Build command:** `pip install -r requirements.txt`
4. **Start command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. **Health check path:** `/health`

### Large model files

If the pickles exceed Git hosting limits, either:

- store them on a private object store (S3, R2, GCS) and download them in the
  build step (`buildCommand: pip install -r requirements.txt && python fetch_model.py`),
- or use [Render Disk](https://render.com/docs/disks) / environment-specific
  uploads to place the files in the project root at runtime.

## Important: pickle version pinning

`.pkl` files are **not** loadable across scikit-learn versions. `requirements.txt`
pins `scikit-learn==1.6.1` because that is the version the model was trained
with. Symptoms of a mismatch look like this:

```
UserWarning: Trying to unpickle estimator ... from version 1.6.1 when using version 1.10.0
AttributeError: Can't get attribute '_RemainderColsList' on
<module 'sklearn.compose._column_transformer'>
```

If you ever retrain the model with a different scikit-learn version, update the
pin in `requirements.txt` to match:

```bash
# inside your training environment
pip show scikit-learn | grep Version
```

## Notes

- The UI sends `loan_percent_income` as a fraction (0–1) — the form collects a
  percentage and converts it automatically. It also auto-computes this ratio
  from `loan_amnt / person_income` (editable manually).
- Categorical values sent to the API match the standard credit-risk schema:
  `person_home_ownership` (RENT / MORTGAGE / OWN / OTHER),
  `loan_intent` (DEBTCONSOLIDATION / EDUCATION / MEDICAL / VENTURE /
  HOMEIMPROVEMENT / PERSONAL), `loan_grade` (A–G),
  `cb_person_default_on_file` (Y / N).
- CORS is left open (`allow_origins=["*"]`) for flexibility; tighten it to your
  frontend domain for production.

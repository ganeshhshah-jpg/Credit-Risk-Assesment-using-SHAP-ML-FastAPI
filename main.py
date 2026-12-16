"""
Credit Risk API — FastAPI backend.

Serves the machine-learning prediction API and the static frontend
(index.html, styles.css, app.js) from a single Render web service.

Expected project layout:

    main.py
    requirements.txt
    render.yaml
    credit_risk_model.pkl      <- your trained model
    best_threshold.pkl         <- your tuned threshold
    static/
        index.html
        styles.css
        app.js
"""

from contextlib import asynccontextmanager

import joblib
import pandas as pd
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ml_model = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    ml_model["model"] = joblib.load("credit_risk_model.pkl")
    ml_model["threshold"] = float(joblib.load("best_threshold.pkl"))
    yield
    ml_model.clear()


app = FastAPI(lifespan=lifespan, title="Credit Risk API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class LoanApplication(BaseModel):
    person_age: int
    person_income: float
    person_home_ownership: str
    person_emp_length: float
    loan_intent: str
    loan_grade: str
    loan_amnt: float
    loan_int_rate: float
    loan_percent_income: float
    cb_person_default_on_file: str
    cb_person_cred_hist_length: int


@app.get("/health")
def health():
    """Health check used by Render and by the frontend status indicator."""
    return {"message": "Credit risk API is running"}


@app.post("/predict")
def predict(data: LoanApplication):
    input_df = pd.DataFrame([data.model_dump()])

    probability = float(ml_model["model"].predict_proba(input_df)[:, 1][0])
    threshold = float(ml_model["threshold"])
    prediction = int(probability >= threshold)

    return {
        "default_probability": round(probability, 4),
        "default_prediction": prediction,
        "threshold": threshold,
        "result": "High Risk" if prediction == 1 else "Low Risk",
    }


# Serve the frontend (static/index.html at "/", styles.css / app.js alongside).
# Mounting happens last so /health and /predict take priority.
app.mount("/", StaticFiles(directory="static", html=True), name="frontend")

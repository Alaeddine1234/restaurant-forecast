import logging
import json
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from joblib import load

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Restaurant Sales Forecast API",
    version="2.0.0",
    description="Forecast restaurant sales with a Random Forest model.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:4173", "http://localhost:3000"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

# ── Paths (always relative to this file, not cwd) ────────────────────────────
BASE_DIR = Path(__file__).parent
DATA_PATH = BASE_DIR.parent / "data" / "sales.csv"
MODEL_PATH = BASE_DIR / "models" / "restaurant_sales_rf.joblib"
FEATURES_PATH = BASE_DIR / "models" / "features.json"

VALID_PRODUCTS = ["pizza", "burger", "salad"]
VALID_WEATHER = ["sunny", "cloudy", "rainy"]
BASE_PRICES = {"pizza": 10.5, "burger": 8.0, "salad": 6.5}
WEATHER_ALIASES = {"rain": "rainy", "pluie": "rainy", "pluvieux": "rainy",
                   "soleil": "sunny", "ensoleille": "sunny",
                   "nuageux": "cloudy", "nuage": "cloudy"}

# ── Startup: load resources ──────────────────────────────────────────────────
try:
    hist = pd.read_csv(DATA_PATH)
    hist["date"] = pd.to_datetime(hist["date"])
    hist = hist.sort_values("date").reset_index(drop=True)
    hist["product_type"] = hist["product_type"].astype(str).str.lower().str.strip()
    logger.info("Loaded %d rows from %s", len(hist), DATA_PATH)
except FileNotFoundError:
    raise RuntimeError(f"Data file not found: {DATA_PATH}")

try:
    model = load(MODEL_PATH)
    logger.info("Loaded model from %s", MODEL_PATH)
except FileNotFoundError:
    raise RuntimeError(f"Model not found: {MODEL_PATH}. Run train_sales_model.py first.")

try:
    with open(FEATURES_PATH, "r", encoding="utf-8") as f:
        FEATURES = json.load(f)["features"]
    logger.info("Loaded %d features", len(FEATURES))
except FileNotFoundError:
    raise RuntimeError(f"Features file not found: {FEATURES_PATH}")


# ── Feature engineering (single-product inference) ───────────────────────────
def feature_engineering(df: pd.DataFrame) -> pd.DataFrame:
    """Same transforms used at training time, applied to a single product slice."""
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values("date").reset_index(drop=True)

    df["dow"] = df["date"].dt.weekday
    df["month"] = df["date"].dt.month
    df["day"] = df["date"].dt.day
    df["quarter"] = df["date"].dt.quarter
    df["is_weekend"] = df["dow"].isin([5, 6]).astype(int)

    if "promo_active" not in df.columns:
        df["promo_active"] = 0
    if "price" not in df.columns:
        df["price"] = 0.0

    # Lags – df is already single-product so shift is safe
    df["lag_1"] = df["sales"].shift(1)
    df["lag_7"] = df["sales"].shift(7)
    df["roll_mean_7"] = df["sales"].shift(1).rolling(7, min_periods=2).mean()
    df["roll_mean_14"] = df["sales"].shift(1).rolling(14, min_periods=5).mean()

    if "product_type" in df.columns:
        df = pd.get_dummies(df, columns=["product_type"], prefix="prod")
    if "weather" in df.columns:
        df = pd.get_dummies(df, columns=["weather"], prefix="meteo")

    # Ensure every feature expected by the model exists
    for col in FEATURES:
        if col not in df.columns:
            df[col] = 0

    keep = [c for c in df.columns if c in FEATURES or c in ("date", "sales")]
    return df[keep]


# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {
        "status": "ok",
        "products": VALID_PRODUCTS,
        "features": len(FEATURES),
        "rows": len(hist),
    }


@app.get("/api/features")
def get_features():
    """Feature importances from the trained model."""
    pairs = sorted(
        zip(FEATURES, model.feature_importances_),
        key=lambda x: -x[1],
    )
    return {
        "features": [
            {"name": name, "importance": round(float(imp), 4)}
            for name, imp in pairs
        ]
    }


@app.get("/api/stats")
def get_stats(product: str = "pizza"):
    """Historical summary statistics for a product."""
    product = product.lower().strip()
    if product not in VALID_PRODUCTS:
        raise HTTPException(400, f"Invalid product. Choose from: {VALID_PRODUCTS}")

    subset = hist[hist["product_type"] == product].copy()
    if subset.empty:
        raise HTTPException(404, f"No data for product '{product}'")

    monthly = (
        subset.groupby(subset["date"].dt.month)["sales"].mean().round(1).to_dict()
    )
    weekly = (
        subset.groupby(subset["date"].dt.weekday)["sales"].mean().round(1).to_dict()
    )

    return {
        "product": product,
        "total_records": len(subset),
        "date_range": {
            "start": subset["date"].min().strftime("%Y-%m-%d"),
            "end": subset["date"].max().strftime("%Y-%m-%d"),
        },
        "sales": {
            "mean": round(float(subset["sales"].mean()), 1),
            "median": round(float(subset["sales"].median()), 1),
            "min": round(float(subset["sales"].min()), 1),
            "max": round(float(subset["sales"].max()), 1),
            "std": round(float(subset["sales"].std()), 1),
        },
        "monthly_avg": {str(k): v for k, v in monthly.items()},
        "weekly_avg": {str(k): v for k, v in weekly.items()},
    }


@app.get("/api/forecast")
def forecast(
    days: int = 14,
    product: str = "pizza",
    promo: int = 0,
    weather: str = "sunny",
    price_factor: float = 1.0,
):
    """
    Returns:
    - forecast: day-by-day future predictions with 80 % CI
    - actual_sales: last 14 days of real data
    - evaluation: model accuracy on last 14 historical days
    - metrics: MAE, RMSE, MAPE, totals
    """
    if not (1 <= days <= 60):
        raise HTTPException(400, "'days' must be between 1 and 60")
    if not (0.5 <= price_factor <= 2.0):
        raise HTTPException(400, "'price_factor' must be between 0.50 and 2.00")

    product = product.lower().strip()
    weather = WEATHER_ALIASES.get(weather.lower().strip(), weather.lower().strip())

    if product not in VALID_PRODUCTS:
        raise HTTPException(400, f"Invalid product '{product}'. Choose from: {VALID_PRODUCTS}")
    if weather not in VALID_WEATHER:
        raise HTTPException(400, f"Invalid weather '{weather}'. Choose from: {VALID_WEATHER}")
    if promo not in (0, 1):
        raise HTTPException(400, "'promo' must be 0 or 1")

    subset = hist[hist["product_type"] == product].copy()
    if subset.empty:
        raise HTTPException(404, f"No data for product '{product}'")

    # ── Historical evaluation ─────────────────────────────────────────────────
    fe_hist = feature_engineering(subset)
    eval_rows = fe_hist.dropna(subset=FEATURES).tail(14)

    if len(eval_rows) < 5:
        raise HTTPException(500, "Not enough historical data to evaluate the model")

    X_eval = eval_rows[FEATURES]
    y_true = eval_rows["sales"].values
    y_pred_eval = model.predict(X_eval)

    mae = float(np.mean(np.abs(y_true - y_pred_eval)))
    rmse = float(np.sqrt(np.mean((y_true - y_pred_eval) ** 2)))
    mape = float(np.mean(np.abs((y_true - y_pred_eval) / y_true)) * 100)

    evaluation = [
        {
            "date": d.strftime("%Y-%m-%d"),
            "actual": round(float(yt), 1),
            "pred": round(float(yp), 1),
            "abs_error": round(float(abs(yt - yp)), 1),
        }
        for d, yt, yp in zip(eval_rows["date"], y_true, y_pred_eval)
    ]

    # ── Future forecast ───────────────────────────────────────────────────────
    price = BASE_PRICES.get(product, 10.0) * price_factor
    cur = subset.copy()
    forecast_results = []

    for _ in range(days):
        next_date = cur["date"].max() + pd.Timedelta(days=1)
        cur = pd.concat(
            [
                cur,
                pd.DataFrame(
                    [
                        {
                            "date": next_date,
                            "product_type": product,
                            "price": round(price, 2),
                            "weather": weather,
                            "promo_active": int(promo),
                            "sales": None,
                        }
                    ]
                ),
            ],
            ignore_index=True,
        )

        fe_cur = feature_engineering(cur)
        row = fe_cur.iloc[[-1]][FEATURES]

        y_hat = float(model.predict(row)[0])

        # 80 % confidence interval from individual tree predictions
        # Use .values to avoid sklearn feature-name warnings on individual trees
        row_arr = row.values
        tree_preds = np.array([est.predict(row_arr)[0] for est in model.estimators_])
        ci_low = float(np.percentile(tree_preds, 10))
        ci_high = float(np.percentile(tree_preds, 90))

        cur.loc[cur.index[-1], "sales"] = y_hat

        forecast_results.append(
            {
                "date": str(next_date.date()),
                "pred_sales": round(y_hat, 1),
                "ci_low": round(max(0.0, ci_low), 1),
                "ci_high": round(ci_high, 1),
            }
        )

    actual_recent = (
        subset.tail(14)[["date", "sales"]]
        .assign(date=lambda d: d["date"].dt.strftime("%Y-%m-%d"))
        .to_dict(orient="records")
    )

    total_forecast = float(sum(f["pred_sales"] for f in forecast_results))
    avg_forecast = total_forecast / days

    return {
        "product": product,
        "params": {
            "promo": int(promo),
            "weather": weather,
            "price": round(price, 2),
            "price_factor": round(float(price_factor), 3),
        },
        "forecast": forecast_results,
        "actual_sales": actual_recent,
        "evaluation": evaluation,
        "metrics": {
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "mape": round(mape, 2),
            "total_forecast": round(total_forecast, 1),
            "avg_forecast": round(avg_forecast, 1),
        },
    }

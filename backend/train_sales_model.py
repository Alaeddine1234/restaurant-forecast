import pandas as pd
import numpy as np
from pathlib import Path
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
from joblib import dump
import json

BASE_DIR = Path(__file__).parent
DATA_PATH = BASE_DIR.parent / "data" / "sales.csv"
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(exist_ok=True)


def feature_engineering(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"])

    # Sort by product then date so lags stay within each product's own history
    df = df.sort_values(["product_type", "date"]).reset_index(drop=True)

    # Temporal features
    df["dow"] = df["date"].dt.weekday
    df["month"] = df["date"].dt.month
    df["day"] = df["date"].dt.day
    df["quarter"] = df["date"].dt.quarter
    df["is_weekend"] = df["dow"].isin([5, 6]).astype(int)

    if "promo_active" not in df.columns:
        df["promo_active"] = 0
    if "price" not in df.columns:
        df["price"] = 0.0

    # Lags computed per product to avoid cross-product contamination
    df["lag_1"] = df.groupby("product_type")["sales"].shift(1)
    df["lag_7"] = df.groupby("product_type")["sales"].shift(7)
    df["roll_mean_7"] = df.groupby("product_type")["sales"].transform(
        lambda x: x.shift(1).rolling(7, min_periods=2).mean()
    )
    df["roll_mean_14"] = df.groupby("product_type")["sales"].transform(
        lambda x: x.shift(1).rolling(14, min_periods=5).mean()
    )

    # One-hot encoding
    if "product_type" in df.columns:
        df = pd.get_dummies(df, columns=["product_type"], prefix="prod")
    if "weather" in df.columns:
        df = pd.get_dummies(df, columns=["weather"], prefix="meteo")

    df = df.dropna().reset_index(drop=True)
    return df


df_raw = pd.read_csv(DATA_PATH)
print(f"Loaded {len(df_raw)} rows, {df_raw['product_type'].nunique()} products")
print(df_raw["product_type"].value_counts().to_string())

df_fe = feature_engineering(df_raw)

TARGET = "sales"
FEATURES = [c for c in df_fe.columns if c not in ["date", TARGET]]

X = df_fe[FEATURES]
y = df_fe[TARGET]

split_idx = int(len(X) * 0.8)
X_train, X_test = X.iloc[:split_idx], X.iloc[split_idx:]
y_train, y_test = y.iloc[:split_idx], y.iloc[split_idx:]

model = RandomForestRegressor(
    n_estimators=400,
    max_features="sqrt",
    min_samples_leaf=5,
    random_state=42,
    n_jobs=-1,
)
model.fit(X_train, y_train)

y_pred = model.predict(X_test)
mae = mean_absolute_error(y_test, y_pred)
rmse = float(np.sqrt(mean_squared_error(y_test, y_pred)))
mape = float(np.mean(np.abs((y_test.values - y_pred) / y_test.values)) * 100)

print(f"\nTest set ({len(X_test)} samples):")
print(f"  MAE:  {mae:.1f}")
print(f"  RMSE: {rmse:.1f}")
print(f"  MAPE: {mape:.1f}%")

importance = sorted(zip(FEATURES, model.feature_importances_), key=lambda x: -x[1])
print("\nTop 10 feature importances:")
for name, imp in importance[:10]:
    bar = "#" * int(imp * 300)
    print(f"  {name:22s} {imp:.4f} {bar}")

dump(model, MODELS_DIR / "restaurant_sales_rf.joblib")
with open(MODELS_DIR / "features.json", "w", encoding="utf-8") as f:
    json.dump({"features": FEATURES}, f, ensure_ascii=False, indent=2)

print(f"\nModel saved -> {MODELS_DIR / 'restaurant_sales_rf.joblib'}")
print(f"Features: {FEATURES}")

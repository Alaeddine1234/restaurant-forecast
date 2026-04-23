"""Generate synthetic multi-product restaurant sales data (2 years)."""
import pandas as pd
import numpy as np
from pathlib import Path

np.random.seed(42)

dates = pd.date_range("2024-01-01", "2025-11-05", freq="D")

products_cfg = {
    "pizza":  {"base_price": 10.5, "base_sales": 145},
    "burger": {"base_price": 8.0,  "base_sales": 92},
    "salad":  {"base_price": 6.5,  "base_sales": 65},
}

# Day-of-week multipliers (Mon=0 … Sun=6)
dow_mult = [0.84, 0.88, 0.96, 1.02, 1.18, 1.30, 1.24]

# Monthly seasonal patterns per product (index = month-1)
season = {
    "pizza":  [1.15, 1.14, 1.05, 0.98, 0.93, 0.86, 0.83, 0.85, 0.94, 1.03, 1.10, 1.20],
    "burger": [0.88, 0.90, 0.98, 1.05, 1.12, 1.22, 1.26, 1.23, 1.10, 1.02, 0.94, 0.87],
    "salad":  [0.78, 0.80, 0.93, 1.06, 1.14, 1.30, 1.33, 1.28, 1.12, 0.97, 0.86, 0.78],
}

weather_pool = ["sunny", "sunny", "sunny", "cloudy", "cloudy", "rainy"]
weather_mult = {"sunny": 1.12, "cloudy": 1.00, "rainy": 0.82}

rows = []
for date in dates:
    dow = date.weekday()
    month = date.month

    # Same weather for all products on a given day
    weather = weather_pool[np.random.randint(len(weather_pool))]

    # Promo: 35% chance Fri-Sun, 10% weekdays
    promo = int(np.random.rand() < (0.35 if dow >= 4 else 0.10))

    for product, cfg in products_cfg.items():
        base_price = cfg["base_price"]
        base_sales = cfg["base_sales"]

        # Occasional price variation (discount or markup)
        price_var = np.random.choice(
            [1.0, 0.90, 0.85, 1.10, 1.15],
            p=[0.60, 0.10, 0.05, 0.15, 0.10],
        )
        price = round(base_price * price_var, 2)

        sales = base_sales
        sales *= dow_mult[dow]
        sales *= season[product][month - 1]
        sales *= weather_mult[weather]
        if promo:
            sales *= 1.28
        # Price elasticity ≈ -0.75
        sales *= (base_price / price) ** 0.75
        # Gaussian noise ±12 %
        sales *= np.random.normal(1.0, 0.12)
        sales = int(max(15, round(sales)))

        rows.append(
            {
                "date": date.strftime("%Y-%m-%d"),
                "sales": sales,
                "product_type": product,
                "price": price,
                "weather": weather,
                "promo_active": promo,
            }
        )

df = (
    pd.DataFrame(rows)
    .sort_values(["date", "product_type"])
    .reset_index(drop=True)
)

output = Path(__file__).parent / "sales.csv"
df.to_csv(output, index=False)
print(f"Generated {len(df)} rows -> {output}")
print(df.groupby("product_type")[["sales", "price"]].describe().round(1).to_string())

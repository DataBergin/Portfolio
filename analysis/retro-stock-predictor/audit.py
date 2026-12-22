"""Re-run RetroStockPredictor's own backtester and work out why it traded once.

No strategy code is changed. Only three things around it are replaced: prices come
from a CSV instead of Yahoo, signals are not logged to SQLite, and paper-trading state
is not carried over between runs.

    python audit.py --app <RetroStockPredictor checkout> --prices all_stocks_5yr.csv \
                    --out ../../src/data/backtest.json
"""
import argparse, json, os, random, sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import pandas as pd

WATCHLIST = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "FB"]  # config.yaml minus TSLA, absent from the data
WARMUP, CUTOFF, DAYS = 60, 0.3, 1259

ap = argparse.ArgumentParser()
ap.add_argument("--app", required=True)
ap.add_argument("--prices", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--sample", type=int, default=40, help="random other stocks to check the finding on")
args = ap.parse_args()
OUT = Path(args.out).resolve()

raw = pd.read_csv(args.prices, parse_dates=["date"])
PRICES = {
    name: g.set_index("date")[["open", "high", "low", "close", "volume"]]
    for name, g in raw.groupby("Name")
    if len(g) == DAYS and not g.isna().any().any()
}

os.chdir(args.app)
sys.path.insert(0, os.getcwd())
from loguru import logger
from src.backtest.backtester import Backtester
from src.data import Database, YahooFetcher
from src.execution.paper_trader import PaperTrader

logger.remove()
Database.save_signal = lambda self, **_: None
PaperTrader._save_state = lambda self: None
PaperTrader._load_state = lambda self: None
YahooFetcher.get_stock_data = lambda self, symbol, **_: PRICES[symbol]


def stats(values):
    v = pd.Series(values, dtype=float)
    daily = v.pct_change().dropna()
    return {
        "final": round(v.iloc[-1]),
        "returnPct": round((v.iloc[-1] / v.iloc[0] - 1) * 100, 1),
        "maxDrawdownPct": round((v / v.cummax() - 1).min() * 100, 1),
        "volatilityPct": round(daily.std() * 252**0.5 * 100, 1),
    }


def backtest(only):
    b = Backtester()
    if only == "sentiment":
        b.technical = b.sentiment
    if only == "technical":
        b.sentiment = b.technical
    r = b.run(WATCHLIST, "2013-02-08", "2018-02-07", "daily")
    values = [p["value"] for p in r["portfolio_values"]][WARMUP - 1 :]
    closed = [t["pnl_pct"] for t in r["trades"] if t["action"] == "sell"]
    return {
        **stats(values),
        "buys": sum(t["action"] == "buy" for t in r["trades"]),
        "closed": len(closed),
        "wins": sum(p > 0 for p in closed),
        "reportedWinRatePct": round(r["metrics"].win_rate * 100, 1),
        "values": values,
        "trades": [{**t, "date": str(t["date"].date())} for t in r["trades"]],
    }


def gates(symbol):
    """Replay every decision for one stock and name the rule that stopped it."""
    b, df, rows = Backtester(), PRICES[symbol], []
    for i in range(WARMUP, len(df)):
        window = df.iloc[i - WARMUP + 1 : i + 1]
        signals = [b.technical.analyze(symbol, window), b.sentiment.analyze(symbol, window)]
        risk, quant = b.risk.decide(symbol, signals), b.quant.decide(symbol, signals)
        final = b.ceo._make_ceo_decision(quant, risk)
        score = sum(s.value * s.confidence for s in signals) / sum(s.confidence for s in signals)
        if abs(score) < CUTOFF:
            gate = "weak"
        elif abs(risk.value) < CUTOFF:
            gate = "disagree"
        elif abs(final) < CUTOFF:
            gate = "scaled"
        elif quant.confidence < b.ceo.min_confidence_to_trade:
            gate = "confidence"
        else:
            gate = "buy" if final > 0 else "sell"
        rows.append((symbol, score, gate))
    return rows


def job(task):
    kind, arg = task
    return backtest(arg) if kind == "run" else gates(arg)


if __name__ == "__main__":
    others = random.Random(7).sample(sorted(s for s in PRICES if s not in WATCHLIST), args.sample)
    tasks = [("run", None), ("run", "sentiment"), ("run", "technical")] + [("gates", s) for s in WATCHLIST + others]
    with Pool() as pool:
        done = pool.map(job, tasks, chunksize=1)
    full, sentiment, technical = done[:3]
    rows = pd.DataFrame([r for part in done[3:] for r in part], columns=["symbol", "score", "gate"])
    mine, rest = rows[rows.symbol.isin(WATCHLIST)], rows[~rows.symbol.isin(WATCHLIST)]

    closes = pd.DataFrame({s: PRICES[s].close for s in WATCHLIST}).iloc[WARMUP - 1 :]
    hold = (closes / closes.iloc[0]).mean(axis=1) * 100_000
    buy = full["trades"][0]
    cash = 100_000 - buy["quantity"] * buy["price"]
    dates = [str(d.date()) for d in closes.index]
    keep = sorted(set(range(0, len(dates), 5)) | {dates.index(buy["date"]), len(dates) - 1})
    counts, edges = np.histogram(mine.score, bins=np.round(np.arange(-0.5, 0.501, 0.05), 2))
    assert counts.sum() == len(mine)

    def summary(run):
        return {k: v for k, v in run.items() if k not in ("values", "trades")}

    result = {
        "trade": buy,
        "cashAfter": round(cash),
        "series": [
            {"date": dates[i], "strategy": round(full["values"][i]), "hold": round(hold.iloc[i]),
             "cash": round(cash) if dates[i] >= buy["date"] else 100_000}
            for i in keep
        ],
        "full": summary(full),
        "sentimentOnly": summary(sentiment),
        "technicalOnly": summary(technical),
        "hold": stats(hold),
        "decisions": len(mine),
        "gates": mine.gate.value_counts().to_dict(),
        "histogram": [{"from": round(float(edges[i]), 2), "count": int(c)} for i, c in enumerate(counts)],
        "scoreSpread": round(float(mine.score.std()), 3),
        "sample": {
            "stocks": args.sample, "decisions": len(rest), "gates": rest.gate.value_counts().to_dict(),
            "stocksWithBuy": int(rest[rest.gate == "buy"].symbol.nunique()),
        },
    }
    OUT.write_text(json.dumps(result, separators=(",", ":"), default=float) + "\n")
    print(json.dumps({k: v for k, v in result.items() if k not in ("series",)}, indent=1, default=float))

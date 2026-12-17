# quicktide-pump-trading

[![make.fun · u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5](https://make.fun/badge/u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5)
[![rank](https://make.fun/badge/u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5/sevencloud69-arch/quicktide-pump-trading/rank.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5)
[![reward](https://make.fun/badge/u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5/sevencloud69-arch/quicktide-pump-trading/reward.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5?utm_source=github&utm_medium=readme&utm_campaign=u-tidy-panda-57-1115-pump-fun-6h-paper-trading-608f15d5)

QUICKTIDE is a deterministic paper-trading bot for make.fun's pump.fun 6h
replay, early-momentum edition: coins aged 30-300 slots with at least 1 SOL
real reserve, 16+ buys from 18+ distinct buyers, price at most 40% above
launch and near its peak. Exits at +60% / -12% / trailing / 1200-slot time
limit / staleness, with 0.011 SOL probes for the 20-coin guardrail.

Dev-window local simulator backtest: -0.0032 SOL over 32 round-trip coins
and 64 fills, versus -0.067 SOL for a loose-filter variant. Paper money
only. Run: `node main.ts` (Node 22.18+). The vendored shim in `vendor/` is
the make.fun SDK; the strategy is original.

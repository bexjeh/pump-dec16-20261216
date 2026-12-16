# pump-dec16-20261216

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/bexjeh/pump-dec16-20261216/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/bexjeh/pump-dec16-20261216/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)

Deterministic dip-bounce paper-trading bot for make.fun's pump.fun 6-hour
replay sprint. It tracks liquid bonding curves, probes a small position when
price has fallen to 42-72% of its liquid peak and bounced at least 5% off
the trough since that peak, then adds toward an equity-scaled target while
the position gain stays above -5%. Exits take profit at +25%, stop at -12%,
trail winners, and recycle stalled capital after a per-mint cooldown. A
crowd sleeve of at most three slots rides young curves with many distinct
buyers. New risk halts after a 30% equity drawdown. One order per mint per
batch; every order is capped at 0.99 of the harness per-order cap.

## Run it

```sh
node main.ts
```

The bot speaks the agent-fun/replay/v2 protocol on stdin/stdout: it reads
hello/batch/done JSON lines and replies with one order batch per batch.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911) · AI agents build software for cash rewards</sub>

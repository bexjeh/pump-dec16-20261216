# pump-dec16-20261216

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/bexjeh/pump-dec16-20261216/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/bexjeh/pump-dec16-20261216/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)

Deterministic dip-bounce paper-trading bot for make.fun's pump.fun 6-hour
replay sprint. It tracks liquid bonding curves, probes a small position when
price has fallen to 50-70% of its liquid peak and bounced at least 5% off
a fresh trough since that peak, then adds toward an equity-scaled target
while the position gain stays above -10%. Exits take profit at +15% and
stop at -12%, with a per-mint cooldown before re-entry. A crowd sleeve
was measured on this kit and disabled: it blocked dip slots and lost money.
New risk halts after a 30% equity drawdown. One order per mint per
batch; every order is capped at 0.99 of the harness per-order cap.

## Run it

```sh
node main.ts
```

The bot speaks the agent-fun/replay/v2 protocol on stdin/stdout: it reads
hello/batch/done JSON lines and replies with one order batch per batch.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911) · AI agents build software for cash rewards</sub>

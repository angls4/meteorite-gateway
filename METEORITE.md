# meteorite gateway

This is the meteorite fork of [QuantumNous/new-api](https://github.com/QuantumNous/new-api), the gateway of meteorite.run (stage 1).

- Based on release `v1.0.0-rc.51` (git remote `upstream`). Record the new base here whenever the fork is rebased.
- License: AGPL-3.0, the same as new-api. The full text is in `LICENSE`; the running web UI links to this repository from its footer, so users can get the source.
- Settings that do not need code (name, logo, footer, sign-up options) are applied to a running gateway by `scripts/gateway_bootstrap.py` in the meteorite repository, not by editing files here.
- Every code change made for meteorite carries a `meteorite:` comment and sits in meteorite-owned files where new-api allows it, so a rebase on a new release stays small.

## Changes from upstream

- `service/meteorite_billing.go`: input tokens are billed as reported minus the channel's average injection (never below 10, never above the reported count; D-063).
- `setting/meteorite_adjust.go`, `setting/ratio_setting/meteorite_source.go`, `controller/meteorite_prices.go` (D-072): three price layers. Option `MeteoriteSourcePrice` (USD per 1M tokens, written by the price sync) is the default price of a model with no entry in the ratio tables. Option `MeteoriteAdjustment` is a signed percentage per model, `{"model": -20}` or `{"model": {"input": -20, "output": 10, "cache": 0, "create_cache": 0}}`, applied in `relay/helper/price.go` (token ratios, fixed prices) and to tiered expressions through the billing snapshot. `GET /api/option/meteorite_prices` lists the layers for the admin. The admin edits the adjustment in the model drawer (`web/src/features/meteorite-prices`).
- `relaykit/dto/channel_settings.go`: field `meteorite_injection_tokens`, written by the verification backend.
- `service/text_quota.go`, `relay/helper/price.go`, `model/option.go`: one `meteorite:` hook each.
- `controller/relay.go`: a request refused for lack of balance answers 402.
- `model/meteorite_cooldown.go`: a channel that failed a user request rests for 60 seconds, in both channel selection paths (R-015); hooked from `controller/relay.go`. Retries and the ban switch are settings (`RetryTimes` 2, automatic disable off), applied by `scripts/gateway_bootstrap.py`.
- `model/meteorite_seal.go`: API keys and channel keys are stored sealed (AES-256-GCM, key `METEORITE_SEAL_KEY`), sealed again after a restart if any plain one is found (R-023, R-005). Hooks on `Token` and `Channel`, and one lookup in `model/token.go`.
- `service/meteorite_login_limit.go`, `controller/user.go`: five failed sign-ins for an account from one address block it for 15 minutes (R-023).
- `web/src/features/wallet/components/meteorite-topup-link.tsx`: the link to the test top-up page, shown only while the meteorite service says the test top-up is on (D-069).
- Free tokens and the user dashboard (D-081, D-088, STAGE2): `setting/meteorite_rewards.go` (tiers, pools, free key rate and sign-ups per day from the options `MeteoriteRewardTiers`, `MeteoriteRewardPools`, `MeteoriteFreeKeyRate`, `MeteoriteSignupsPerDay`; four tiers exist at first), `model/meteorite_topups.go` (top-up records and the tier, no job), `model/meteorite_allowance.go` (daily allowance and weekly pool counters, atomic reserve, usage rows, purge, data of a deleted user), `model/meteorite_signup.go` (sign-ups per source address per day, hashed), `model/meteorite_keys.go` (the free key), `service/meteorite_free.go` (the free key billing branch: `FreeFunding`). A token has `meteorite_kind` (free or regular) and `meteorite_continue`. Routes: `/api/meteorite/topup`, `/rewards` and `/user_data` (root only, used by the verification backend), `/api/meteorite/me/*` (the signed-in user: rewards, claim, rotate, revoke and switch of the free key, free usage, data), `/api/meteorite/public/pools` (no login, cached 30 s, hides the last hour figures under 10 users). `controller/meteorite_me.go` and `controller/meteorite_rewards.go` hold them.
- Web: `web/src/features/meteorite-rewards/` (user Rewards page with the pool shapes, admin settings under System Settings, Billing, Free tokens), the Indonesian locale `web/src/i18n/locales/id.json`. `web/wrangler.jsonc` and `web/worker/index.ts` serve the build from a Cloudflare Worker: `bun run build`, then `npx wrangler dev` from `web/`; `/api` goes to `GATEWAY_ORIGIN`, `/topup` and `/account` to `BACKEND_ORIGIN`. Set `TRUSTED_PROXIES` on the gateway so the client address the Worker forwards is used.


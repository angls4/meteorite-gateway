package setting

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
)

// meteorite: the tiers and pools of free tokens (D-075, D-083). The verification backend owns them
// and writes them as two options. A tier is a threshold of top-ups in the last 30 days and a daily
// allowance in tokens; a pool is a shared weekly amount of tokens for some models and some tiers.

type RewardTier struct {
	ID          int     `json:"id"`
	Name        string  `json:"name"`
	MinTopupUSD float64 `json:"min_topup_usd"`
	DailyTokens int64   `json:"daily_tokens"`
	// default limits of every key of a user in this tier; 0 means no limit (R-040)
	RpmLimit int `json:"rpm_limit"`
	TpmLimit int `json:"tpm_limit"`
}

type RewardPool struct {
	ID         int      `json:"id"`
	Name       string   `json:"name"`
	Shape      string   `json:"shape"`
	SizeTokens int64    `json:"size_tokens"`
	Models     []string `json:"models"`
	TierIDs    []int    `json:"tier_ids"`
	// meteorite: R-088, D-155. The schedule: the pool gives tokens from StartedAt (at once when 0) until
	// EndsAt (never when 0), and refills every IntervalDays from StartedAt. A nil interval is a pool
	// saved before schedules existed, which keeps refilling every Monday at 00:01 UTC whatever its
	// start; 0 never refills.
	StartedAt    int64 `json:"started_at,omitempty"`
	EndsAt       int64 `json:"ends_at,omitempty"`
	IntervalDays *int  `json:"interval_days,omitempty"`
	// meteorite: D-153. An ended pool gives no more tokens but stays in the list, with the dates it ran
	// and what it gave, snapshotted when it ended, for the Rewards page's past pools.
	EndedAt     int64 `json:"ended_at,omitempty"`
	GivenTokens int64 `json:"given_tokens,omitempty"`
	GivenUsers  int64 `json:"given_users,omitempty"`
}

// Ended says the pool was ended and snapshotted (D-153), by the admin or when its end passed.
func (p RewardPool) Ended() bool { return p.EndedAt > 0 }

// The first Monday after the epoch at 00:01 UTC: 1970-01-05 00:01:00, the anchor of pools saved
// without a start, so their period numbers are the week numbers their counters were kept under.
const rewardPoolLegacyAnchor = 4*86400 + 60

func (p RewardPool) interval() int64 {
	if p.IntervalDays == nil {
		return 7 * 86400
	}
	return int64(max(0, *p.IntervalDays)) * 86400
}

func (p RewardPool) anchor() int64 {
	if p.IntervalDays != nil && p.StartedAt > 0 {
		return p.StartedAt
	}
	return rewardPoolLegacyAnchor
}

// Over says the pool gives no more tokens: it was ended, or its end has passed.
func (p RewardPool) Over(now int64) bool { return p.Ended() || (p.EndsAt > 0 && now >= p.EndsAt) }

// Upcoming says the pool is scheduled and has not started yet.
func (p RewardPool) Upcoming(now int64) bool { return !p.Over(now) && p.StartedAt > now }

// Live says the pool gives tokens now.
func (p RewardPool) Live(now int64) bool { return !p.Over(now) && p.StartedAt <= now }

// PeriodStart is the time the pool's current period began: its start for a pool that never refills.
func (p RewardPool) PeriodStart(now int64) int64 {
	a, n := p.anchor(), p.interval()
	if n == 0 || now < a {
		return a
	}
	return a + (now-a)/n*n
}

// PeriodKey is the key of the pool's counter for the current period. A scheduled pool with a start
// uses the period's start time, which stays unique when the admin moves the start or the interval;
// any other pool uses the period number from the legacy anchor, which for a pool saved before
// schedules is the week number its counters were kept under (D-155).
func (p RewardPool) PeriodKey(now int64) int64 {
	if p.IntervalDays != nil && p.StartedAt > 0 {
		return p.PeriodStart(now)
	}
	n := p.interval()
	if n == 0 || now < rewardPoolLegacyAnchor {
		return 0
	}
	return (now - rewardPoolLegacyAnchor) / n
}

// NextRefill is when the pool next refills to its full size, or 0 when it will not refill again.
func (p RewardPool) NextRefill(now int64) int64 {
	n := p.interval()
	if n == 0 || p.Over(now) {
		return 0
	}
	next := p.PeriodStart(now) + n
	if p.EndsAt > 0 && next >= p.EndsAt {
		return 0
	}
	return next
}

// IntervalDaysOrDefault is the refill interval in days, 0 for a pool that never refills.
func (p RewardPool) IntervalDaysOrDefault() int { return int(p.interval() / 86400) }

var (
	// the four tiers a new gateway starts with (R-034); the admin can change every number
	rewardTiers = []RewardTier{
		{ID: 1, Name: "Sampler", MinTopupUSD: 0, DailyTokens: 30000},
		{ID: 2, Name: "Enjoyer", MinTopupUSD: 5, DailyTokens: 150000},
		{ID: 3, Name: "Consumer", MinTopupUSD: 25, DailyTokens: 600000},
		{ID: 4, Name: "Devourer", MinTopupUSD: 100, DailyTokens: 2000000},
	}
	rewardPools   []RewardPool
	rewardsMutex  sync.RWMutex
	rewardTiersJS = `[{"id":1,"name":"Sampler","min_topup_usd":0,"daily_tokens":30000},{"id":2,"name":"Enjoyer","min_topup_usd":5,"daily_tokens":150000},{"id":3,"name":"Consumer","min_topup_usd":25,"daily_tokens":600000},{"id":4,"name":"Devourer","min_topup_usd":100,"daily_tokens":2000000}]`
	rewardPoolsJS = "[]"
)

func UpdateMeteoriteRewardTiersByJSONString(jsonStr string) error {
	var parsed []RewardTier
	if jsonStr != "" {
		if err := common.UnmarshalJsonStr(jsonStr, &parsed); err != nil {
			return err
		}
	}
	for _, t := range parsed {
		if t.MinTopupUSD < 0 || t.DailyTokens < 0 {
			return fmt.Errorf("tier %q has a negative number", t.Name)
		}
	}
	sort.Slice(parsed, func(i, j int) bool { return parsed[i].MinTopupUSD < parsed[j].MinTopupUSD })
	rewardsMutex.Lock()
	rewardTiers = parsed
	if jsonStr != "" {
		rewardTiersJS = jsonStr
	} else {
		rewardTiersJS = "[]"
	}
	rewardsMutex.Unlock()
	return nil
}

func UpdateMeteoriteRewardPoolsByJSONString(jsonStr string) error {
	var parsed []RewardPool
	if jsonStr != "" {
		if err := common.UnmarshalJsonStr(jsonStr, &parsed); err != nil {
			return err
		}
	}
	for _, p := range parsed {
		if p.SizeTokens <= 0 {
			return fmt.Errorf("pool %q has no size", p.Name)
		}
		if p.IntervalDays != nil && (*p.IntervalDays < 0 || *p.IntervalDays > 366) {
			return fmt.Errorf("pool %q has an interval outside 0 to 366 days", p.Name)
		}
		if p.EndsAt > 0 && p.StartedAt > 0 && p.EndsAt <= p.StartedAt {
			return fmt.Errorf("pool %q ends before it starts", p.Name)
		}
	}
	rewardsMutex.Lock()
	rewardPools = parsed
	if jsonStr != "" {
		rewardPoolsJS = jsonStr
	} else {
		rewardPoolsJS = "[]"
	}
	rewardsMutex.Unlock()
	return nil
}

func MeteoriteRewardTiers2JSONString() string {
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	return rewardTiersJS
}

func MeteoriteRewardPools2JSONString() string {
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	return rewardPoolsJS
}

// RewardTierForTopupCents is the tier with the highest threshold the top-up total reaches; false
// when no tier is set.
func RewardTierForTopupCents(totalCents int64) (RewardTier, bool) {
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	found := false
	var best RewardTier
	for _, t := range rewardTiers {
		if int64(t.MinTopupUSD*100+0.5) <= totalCents {
			best, found = t, true
		}
	}
	return best, found
}

// RewardPoolsFor are the live pools that cover a model and may be used by a tier.
func RewardPoolsFor(modelName string, tierID int) []RewardPool {
	now := time.Now().Unix()
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	var out []RewardPool
	for _, p := range rewardPools {
		if p.Live(now) && containsString(p.Models, modelName) && containsInt(p.TierIDs, tierID) {
			out = append(out, p)
		}
	}
	return out
}

// OrderPools applies a key's own list of pool ids ("3,1"): only the listed pools stay, in that
// order. An empty list leaves every pool as it is.
func OrderPools(pools []RewardPool, order string) []RewardPool {
	if strings.TrimSpace(order) == "" {
		return pools
	}
	var out []RewardPool
	for _, part := range strings.Split(order, ",") {
		id, err := strconv.Atoi(strings.TrimSpace(part))
		if err != nil {
			continue
		}
		for _, p := range pools {
			if p.ID == id {
				out = append(out, p)
				break
			}
		}
	}
	return out
}

// RewardPoolByID finds a pool that is live or upcoming, for a key's own pool list.
func RewardPoolByID(id int) (RewardPool, bool) {
	now := time.Now().Unix()
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	for _, p := range rewardPools {
		if p.ID == id && !p.Over(now) {
			return p, true
		}
	}
	return RewardPool{}, false
}

// MeteoriteRewardPools are the pools that give tokens now (R-088).
func MeteoriteRewardPools() []RewardPool {
	now := time.Now().Unix()
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	out := make([]RewardPool, 0, len(rewardPools))
	for _, p := range rewardPools {
		if p.Live(now) {
			out = append(out, p)
		}
	}
	return out
}

// MeteoriteUpcomingRewardPools are the scheduled pools that have not started, soonest first (R-089).
func MeteoriteUpcomingRewardPools() []RewardPool {
	now := time.Now().Unix()
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	var out []RewardPool
	for _, p := range rewardPools {
		if p.Upcoming(now) {
			out = append(out, p)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].StartedAt < out[j].StartedAt })
	return out
}

// MeteoriteEndedRewardPools are the pools that no longer give tokens, newest end first (D-153). A
// pool whose end passed but has no snapshot yet is listed with its end as the end.
func MeteoriteEndedRewardPools() []RewardPool {
	now := time.Now().Unix()
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	var out []RewardPool
	for _, p := range rewardPools {
		if p.Over(now) {
			if !p.Ended() {
				p.EndedAt = p.EndsAt
			}
			out = append(out, p)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].EndedAt > out[j].EndedAt })
	return out
}

// MeteoriteDueRewardPools are the pools whose end passed and that have no snapshot yet.
func MeteoriteDueRewardPools() []RewardPool {
	now := time.Now().Unix()
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	var out []RewardPool
	for _, p := range rewardPools {
		if !p.Ended() && p.Over(now) {
			out = append(out, p)
		}
	}
	return out
}

// EarliestRefill is the soonest next refill among pools, or 0 when none will refill.
func EarliestRefill(pools []RewardPool, now int64) int64 {
	var out int64
	for _, p := range pools {
		if r := p.NextRefill(now); r > 0 && (out == 0 || r < out) {
			out = r
		}
	}
	return out
}

// MeteoriteAllRewardPools is the whole stored list, live and ended, in the admin's order.
func MeteoriteAllRewardPools() []RewardPool {
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	return append([]RewardPool(nil), rewardPools...)
}

func containsString(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

func containsInt(list []int, n int) bool {
	for _, v := range list {
		if v == n {
			return true
		}
	}
	return false
}

var (
	freeKeyRatePerMinute = 20
	freeKeyRateMutex     sync.RWMutex
)

// UpdateMeteoriteFreeKeyRate sets how many requests a free key may make per minute (R-039).
func UpdateMeteoriteFreeKeyRate(value string) error {
	n := 0
	if _, err := fmt.Sscanf(value, "%d", &n); err != nil || n < 1 || n > 100000 {
		return fmt.Errorf("the free key rate must be a number from 1 to 100000")
	}
	freeKeyRateMutex.Lock()
	freeKeyRatePerMinute = n
	freeKeyRateMutex.Unlock()
	return nil
}

func MeteoriteFreeKeyRate() int {
	freeKeyRateMutex.RLock()
	defer freeKeyRateMutex.RUnlock()
	return freeKeyRatePerMinute
}

var (
	signupsPerDay      = 3
	signupsPerDayMutex sync.RWMutex
)

// UpdateMeteoriteSignupsPerDay sets how many sign-ups one source address may make per day (R-029);
// 0 turns the limit off, for a development gateway.
func UpdateMeteoriteSignupsPerDay(value string) error {
	n := 0
	if _, err := fmt.Sscanf(value, "%d", &n); err != nil || n < 0 || n > 100000 {
		return fmt.Errorf("the sign-up limit must be a number from 0 to 100000")
	}
	signupsPerDayMutex.Lock()
	signupsPerDay = n
	signupsPerDayMutex.Unlock()
	return nil
}

func MeteoriteSignupsPerDay() int {
	signupsPerDayMutex.RLock()
	defer signupsPerDayMutex.RUnlock()
	return signupsPerDay
}

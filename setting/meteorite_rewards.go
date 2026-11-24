package setting

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"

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
}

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

// RewardPoolsFor are the pools that cover a model and may be used by a tier.
func RewardPoolsFor(modelName string, tierID int) []RewardPool {
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	var out []RewardPool
	for _, p := range rewardPools {
		if containsString(p.Models, modelName) && containsInt(p.TierIDs, tierID) {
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

func RewardPoolByID(id int) (RewardPool, bool) {
	rewardsMutex.RLock()
	defer rewardsMutex.RUnlock()
	for _, p := range rewardPools {
		if p.ID == id {
			return p, true
		}
	}
	return RewardPool{}, false
}

func MeteoriteRewardPools() []RewardPool {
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

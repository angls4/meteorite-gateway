package controller

import (
	"cmp"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
)

// meteorite: the admin API the verification backend uses for free tokens (D-081). It sits behind
// the root session like the option API and is not reachable from outside.

type meteoriteTopupRequest struct {
	UserId     int     `json:"user_id"`
	AmountUSD  float64 `json:"amount_usd"`
	PaymentRef string  `json:"payment_ref"`
	At         int64   `json:"at"`
}

// MeteoriteRecordTopup stores a successful top-up once per payment reference.
func MeteoriteRecordTopup(c *gin.Context) {
	var req meteoriteTopupRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.UserId <= 0 ||
		req.AmountUSD <= 0 || req.PaymentRef == "" || len(req.PaymentRef) > 64 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid top-up"})
		return
	}
	if req.At <= 0 {
		req.At = time.Now().Unix()
	}
	stored, err := model.RecordMeteoriteTopup(req.UserId, req.PaymentRef, req.AmountUSD, req.At)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"stored": stored})
}

type meteoritePoolView struct {
	Id           int      `json:"id"`
	Name         string   `json:"name"`
	Shape        string   `json:"shape"`
	SizeTokens   int64    `json:"size_tokens"`
	UsedTokens   int64    `json:"used_tokens"`
	Models       []string `json:"models"`
	IntervalDays int      `json:"interval_days"`
	NextRefillAt any      `json:"next_refill_at"`
	EndsAt       any      `json:"ends_at"`
}

// MeteoriteUserRewards is the tier, the allowance used today and the pools one user may use,
// for the verification backend (root session).
func MeteoriteUserRewards(c *gin.Context) {
	userId, err := strconv.Atoi(c.Query("user_id"))
	if err != nil || userId <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid user"})
		return
	}
	out, err := meteoriteRewardsOf(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, out)
}

func meteoriteRewardsOf(userId int) (gin.H, error) {
	now := time.Now().Unix()
	total, err := model.MeteoriteTopupTotalCents(userId, now)
	if err != nil {
		return nil, err
	}
	tier, ok := setting.RewardTierForTopupCents(total)
	out := gin.H{"topup_total_usd": float64(total) / 100, "tier": nil, "next_tier": nil, "pools": []meteoritePoolView{}}
	if ok {
		used, err := model.MeteoriteAllowanceUsed(userId, now)
		if err != nil {
			return nil, err
		}
		out["tier"] = gin.H{"id": tier.ID, "name": tier.Name, "min_topup_usd": tier.MinTopupUSD,
			"daily_tokens": tier.DailyTokens, "used_today": used}
		pools := []meteoritePoolView{}
		for _, p := range setting.MeteoriteRewardPools() {
			for _, id := range p.TierIDs {
				if id == tier.ID {
					usedPool, _ := model.MeteoritePoolUsed(p.ID, now)
					pools = append(pools, meteoritePoolView{p.ID, p.Name, p.Shape, p.SizeTokens, usedPool, p.Models,
						p.IntervalDaysOrDefault(), meteoriteTimeOrNil(p.NextRefill(now)), meteoriteTimeOrNil(p.EndsAt)})
					break
				}
			}
		}
		out["pools"] = pools
		out["next_tier"] = meteoriteNextTier(tier)
	}
	// meteorite: the whole tier ladder and the pools that open at a higher tier, for the rewards
	// page (RewardsScreen): every tier with its tokens a day, and each locked pool with the lowest
	// tier that opens it.
	tiers := meteoriteTiers()
	slices.SortFunc(tiers, func(a, b setting.RewardTier) int { return cmp.Compare(a.MinTopupUSD, b.MinTopupUSD) })
	ladder := make([]gin.H, 0, len(tiers))
	for _, t := range tiers {
		ladder = append(ladder, gin.H{"id": t.ID, "name": t.Name, "min_topup_usd": t.MinTopupUSD, "daily_tokens": t.DailyTokens})
	}
	out["tiers"] = ladder
	locked := []gin.H{}
	for _, p := range setting.MeteoriteRewardPools() {
		if ok && slices.Contains(p.TierIDs, tier.ID) {
			continue
		}
		for _, t := range tiers {
			if slices.Contains(p.TierIDs, t.ID) && (!ok || t.MinTopupUSD > tier.MinTopupUSD) {
				locked = append(locked, gin.H{"id": p.ID, "name": p.Name, "shape": p.Shape, "size_tokens": p.SizeTokens,
					"models": p.Models, "opens_at_tier": t.Name, "interval_days": p.IntervalDaysOrDefault(),
					"next_refill_at": meteoriteTimeOrNil(p.NextRefill(now)), "ends_at": meteoriteTimeOrNil(p.EndsAt)})
				break
			}
		}
	}
	out["locked_pools"] = locked
	// meteorite: R-089, pools scheduled to start later, with the tiers that will open them
	upcoming := []gin.H{}
	for _, p := range setting.MeteoriteUpcomingRewardPools() {
		upcoming = append(upcoming, gin.H{"id": p.ID, "name": p.Name, "shape": p.Shape, "size_tokens": p.SizeTokens,
			"models": p.Models, "tiers": meteoriteTierNames(p.TierIDs), "starts_at": meteoriteTimeOrNil(p.StartedAt),
			"ends_at": meteoriteTimeOrNil(p.EndsAt), "interval_days": p.IntervalDaysOrDefault()})
	}
	out["upcoming_pools"] = upcoming
	return out, nil
}

func meteoriteNextTier(current setting.RewardTier) any {
	var next *setting.RewardTier
	for _, t := range meteoriteTiers() {
		if t.MinTopupUSD > current.MinTopupUSD && (next == nil || t.MinTopupUSD < next.MinTopupUSD) {
			t := t
			next = &t
		}
	}
	if next == nil {
		return nil
	}
	return gin.H{"name": next.Name, "min_topup_usd": next.MinTopupUSD, "daily_tokens": next.DailyTokens}
}

func meteoriteTiers() []setting.RewardTier {
	var tiers []setting.RewardTier
	if err := common.UnmarshalJsonStr(setting.MeteoriteRewardTiers2JSONString(), &tiers); err != nil {
		return nil
	}
	return tiers
}

// MeteoriteUserData is what the rewards mechanism holds about a user, for the data download:
// the free usage rows of the last 90 days and the top-ups the tier is worked out from.
func MeteoriteUserData(c *gin.Context) {
	userId, err := strconv.Atoi(c.Query("user_id"))
	if err != nil || userId <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid user"})
		return
	}
	now := time.Now().Unix()
	usage, err := model.MeteoriteFreeUsageSince(userId, now-90*24*3600)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var topups []model.MeteoriteTopup
	if err := model.DB.Where("user_id = ?", userId).Order("id").Find(&topups).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"free_token_usage": usage, "topups": topups})
}

// MeteoriteEndPool ends a pool now (D-153). Root only.
func MeteoriteEndPool(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiErrorMsg(c, "invalid pool id")
		return
	}
	pool, err := model.MeteoriteEndPool(id, time.Now().Unix())
	if errors.Is(err, model.ErrMeteoritePoolNotFound) || errors.Is(err, model.ErrMeteoritePoolEnded) {
		common.ApiErrorMsg(c, err.Error())
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, pool)
}

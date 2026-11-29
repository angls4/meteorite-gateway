package controller

import (
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

// meteorite: the rewards endpoints of a signed-in user (STAGE2-19, D-088). They use the gateway
// session of the user, so a user reads and changes only their own data; the free key is the only
// key they manage here, regular keys stay on the gateway's own token page.

const meteoriteFreeKeyName = "default"

func meteoriteFreeKeyView(userId int) (any, error) {
	token, err := model.MeteoriteFreeToken(userId)
	if err != nil || token == nil {
		return nil, err
	}
	return meteoriteKeyOf(token), nil
}

// MeteoriteMe is everything the rewards page and the home cards need in one call.
func MeteoriteMe(c *gin.Context) {
	userId := c.GetInt("id")
	user, err := model.GetUserById(userId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	rewards, err := meteoriteRewardsOf(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	key, err := meteoriteFreeKeyView(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if tier, ok, err := model.MeteoriteTierOf(userId, time.Now().Unix()); err == nil && ok {
		rewards["limits"] = gin.H{"rpm": tier.RpmLimit, "tpm": tier.TpmLimit}
	}
	rewards["email_verified"] = user.Email != ""
	rewards["balance_usd"] = float64(user.Quota) / common.QuotaPerUnit
	rewards["free_key"] = key
	common.ApiSuccess(c, rewards)
}

// MeteoriteMeClaim makes the free key once, only for an account with a verified email. A second
// claim returns the state of the key without a secret.
func MeteoriteMeClaim(c *gin.Context) {
	userId := c.GetInt("id")
	user, err := model.GetUserById(userId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if user.Email == "" {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "message": "verify your email first"})
		return
	}
	if existing, err := model.MeteoriteFreeToken(userId); err != nil {
		common.ApiError(c, err)
		return
	} else if existing != nil {
		common.ApiSuccess(c, gin.H{"key": meteoriteKeyOf(existing), "secret": nil})
		return
	}
	token, secret, err := model.MeteoriteCreateKey(userId, meteoriteFreeKeyName, "",
		operation_setting.GetMaxUserTokens())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	reply := gin.H{"key": meteoriteKeyOf(token), "secret": nil}
	if secret != "" {
		reply["secret"] = "sk-" + secret
	}
	common.ApiSuccess(c, reply)
}

// meteoriteOwnFreeKey is the key named by ?id=, else the user's first key.
func meteoriteOwnFreeKey(c *gin.Context) (*model.Token, bool) {
	if id, _ := strconv.Atoi(c.Query("id")); id > 0 {
		token, err := model.GetTokenByIds(id, c.GetInt("id"))
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"success": false, "message": "no such key"})
			return nil, false
		}
		return token, true
	}
	token, err := model.MeteoriteFreeToken(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return nil, false
	}
	if token == nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "message": "no free key"})
		return nil, false
	}
	return token, true
}

func MeteoriteMeRotate(c *gin.Context) {
	token, ok := meteoriteOwnFreeKey(c)
	if !ok {
		return
	}
	secret, err := model.MeteoriteRotateKey(token.UserId, token.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"secret": "sk-" + secret})
}

func MeteoriteMeRevoke(c *gin.Context) {
	token, ok := meteoriteOwnFreeKey(c)
	if !ok {
		return
	}
	if err := token.Delete(); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"revoked": true})
}

func MeteoriteMeSwitch(c *gin.Context) {
	var req struct {
		Continue bool `json:"continue"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid request"})
		return
	}
	token, ok := meteoriteOwnFreeKey(c)
	if !ok {
		return
	}
	if err := model.MeteoriteSetContinue(token.UserId, token.Id, req.Continue); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"continue": req.Continue})
}

// MeteoriteMeUsage lists the free token requests of the last 30 days, newest first.
func MeteoriteMeUsage(c *gin.Context) {
	rows, err := model.MeteoriteFreeUsageSince(c.GetInt("id"), time.Now().Unix()-30*24*3600)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if len(rows) > 100 {
		rows = rows[len(rows)-100:]
	}
	common.ApiSuccess(c, rows)
}

// MeteoriteMeData is the data download of the rewards mechanism for the signed-in user.
func MeteoriteMeData(c *gin.Context) {
	userId := c.GetInt("id")
	usage, err := model.MeteoriteFreeUsageSince(userId, time.Now().Unix()-90*24*3600)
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

// meteoriteMinUsersShown is the privacy guard of R-038.
const meteoriteMinUsersShown = 10

// MeteoritePublicPools is the share left of every pool and the free token use of the last hour,
// with no personal data (R-037, R-038). The edge caches it for 30 seconds.
func MeteoritePublicPools(c *gin.Context) {
	now := time.Now().Unix()
	pools := []gin.H{}
	for _, p := range setting.MeteoriteRewardPools() {
		used, err := model.MeteoritePoolUsed(p.ID, now)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		var tokens, requests, users int64
		if err := model.MeteoriteHourStats(p.ID, now, &tokens, &requests, &users); err != nil {
			common.ApiError(c, err)
			return
		}
		left := 0.0
		if p.SizeTokens > 0 {
			left = 100 * (1 - float64(used)/float64(p.SizeTokens))
			if left < 0 {
				left = 0
			}
		}
		hour := gin.H{"fewer_than_users": meteoriteMinUsersShown}
		if users >= meteoriteMinUsersShown {
			hour = gin.H{"tokens": tokens, "requests": requests, "users": users}
		}
		// meteorite: the names of the tiers that may use the pool, so the Rewards page can say which
		// pools open at a higher tier (R-087); names only, as in the tier ladder.
		tierNames := meteoriteTierNames(p.TierIDs)
		pools = append(pools, gin.H{
			"name": p.Name, "shape": p.Shape, "size_tokens": p.SizeTokens,
			"share_left": roundOneDecimal(left), "used_up": used >= p.SizeTokens, "hour": hour,
			"tokens_left": max(0, p.SizeTokens-used), "models": p.Models, "tiers": tierNames,
			// meteorite: R-089, each pool's own schedule
			"interval_days": p.IntervalDaysOrDefault(), "next_refill_at": meteoriteTimeOrNil(p.NextRefill(now)),
			"ends_at": meteoriteTimeOrNil(p.EndsAt),
		})
	}
	// meteorite: pools scheduled to start later, soonest first (R-089)
	upcoming := []gin.H{}
	for _, p := range setting.MeteoriteUpcomingRewardPools() {
		upcoming = append(upcoming, gin.H{
			"name": p.Name, "shape": p.Shape, "size_tokens": p.SizeTokens, "models": p.Models,
			"tiers": meteoriteTierNames(p.TierIDs), "starts_at": meteoriteTimeOrNil(p.StartedAt),
			"ends_at": meteoriteTimeOrNil(p.EndsAt), "interval_days": p.IntervalDaysOrDefault(),
		})
	}
	// meteorite: the tier ladder for Home and Docs (R-060, R-083): names, thresholds, free tokens a
	// day and the minute limit, straight from the admin settings so no page hard-codes them.
	tiers := []gin.H{}
	for _, t := range meteoriteTiers() {
		tiers = append(tiers, gin.H{"name": t.Name, "min_topup_usd": t.MinTopupUSD,
			"daily_tokens": t.DailyTokens, "rpm_limit": t.RpmLimit})
	}
	// meteorite: pools the admin ended, newest first, with the snapshot taken when they ended (D-153);
	// the user count follows the same privacy guard as the hour figures.
	ended := []gin.H{}
	for _, p := range setting.MeteoriteEndedRewardPools() {
		users := gin.H{"fewer_than": meteoriteMinUsersShown}
		if p.GivenUsers >= meteoriteMinUsersShown {
			users = gin.H{"count": p.GivenUsers}
		}
		ended = append(ended, gin.H{
			"name": p.Name, "shape": p.Shape, "size_tokens": p.SizeTokens, "models": p.Models,
			"started_at":   time.Unix(p.StartedAt, 0).UTC().Format(time.RFC3339),
			"ended_at":     time.Unix(p.EndedAt, 0).UTC().Format(time.RFC3339),
			"tokens_given": p.GivenTokens, "users": users,
		})
	}
	c.Header("Cache-Control", "public, max-age=30")
	c.JSON(http.StatusOK, gin.H{"pools": pools, "upcoming": upcoming, "tiers": tiers, "ended": ended})
}

func meteoriteTierNames(ids []int) []string {
	names := []string{}
	for _, t := range meteoriteTiers() {
		if slices.Contains(ids, t.ID) {
			names = append(names, t.Name)
		}
	}
	return names
}

// meteoriteTimeOrNil writes a Unix time as RFC 3339 in UTC, or null when it is 0.
func meteoriteTimeOrNil(t int64) any {
	if t <= 0 {
		return nil
	}
	return time.Unix(t, 0).UTC().Format(time.RFC3339)
}

func roundOneDecimal(v float64) float64 {
	var out float64
	_, _ = fmt.Sscanf(fmt.Sprintf("%.1f", v), "%f", &out)
	return out
}

// MeteoriteKeyLimits lists the keys that carry an override of the minute limits (R-040). Root only.
func MeteoriteKeyLimits(c *gin.Context) {
	tokens, err := model.MeteoriteKeysWithLimits()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	out := make([]gin.H, 0, len(tokens))
	for _, t := range tokens {
		out = append(out, gin.H{"token_id": t.Id, "user_id": t.UserId, "name": t.Name,
			"kind": t.MeteoriteKind, "rpm_limit": t.RpmLimit, "tpm_limit": t.TpmLimit})
	}
	common.ApiSuccess(c, out)
}

// MeteoriteSetKeyLimits sets the override of one key; 0 for both clears it. Root only.
func MeteoriteSetKeyLimits(c *gin.Context) {
	var req struct {
		TokenId  int `json:"token_id"`
		RpmLimit int `json:"rpm_limit"`
		TpmLimit int `json:"tpm_limit"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.TokenId <= 0 ||
		req.RpmLimit < 0 || req.TpmLimit < 0 || req.RpmLimit > 1000000 || req.TpmLimit > 1000000000 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid limits"})
		return
	}
	if err := model.MeteoriteSetKeyLimits(req.TokenId, req.RpmLimit, req.TpmLimit); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"token_id": req.TokenId})
}

// MeteoriteMeAck hides the banner that tells the owner of a former free key nothing changes (D-038).
func MeteoriteMeAck(c *gin.Context) {
	token, ok := meteoriteOwnFreeKey(c)
	if !ok {
		return
	}
	if err := model.MeteoriteAckMigration(token.UserId, token.Id); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"ack": true})
}

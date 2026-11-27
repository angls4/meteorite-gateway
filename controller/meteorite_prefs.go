package controller

import (
	"net/http"
	"time"
	_ "time/tzdata" // meteorite: time zones resolve without the host's zoneinfo

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

// meteoriteDefaultTimeZone is the zone every reset time is shown in until a user picks one (spec 6).
const meteoriteDefaultTimeZone = "Asia/Jakarta"

type meteoritePrefs struct {
	EmailNews       bool   `json:"email_news"`
	EmailPromotions bool   `json:"email_promotions"`
	TimeZone        string `json:"time_zone"`
}

// MeteoriteMePrefs returns the signed-in user's email choices and time zone (SettingsScreen).
func MeteoriteMePrefs(c *gin.Context) {
	user, err := model.GetUserById(c.GetInt("id"), true)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	s := user.GetSetting()
	zone := s.MeteoriteTimeZone
	if zone == "" {
		zone = meteoriteDefaultTimeZone
	}
	common.ApiSuccess(c, meteoritePrefs{EmailNews: s.MeteoriteEmailNews, EmailPromotions: s.MeteoriteEmailPromotions, TimeZone: zone})
}

// MeteoriteMeSetPrefs saves the email choices and the time zone. News and promotions are two
// separate choices (R-032); the time zone must be a valid IANA name.
func MeteoriteMeSetPrefs(c *gin.Context) {
	var req meteoritePrefs
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid request"})
		return
	}
	if req.TimeZone == "" {
		req.TimeZone = meteoriteDefaultTimeZone
	}
	if len(req.TimeZone) > 64 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid time zone"})
		return
	}
	if _, err := time.LoadLocation(req.TimeZone); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid time zone"})
		return
	}
	user, err := model.GetUserById(c.GetInt("id"), true)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	s := user.GetSetting()
	s.MeteoriteEmailNews = req.EmailNews
	s.MeteoriteEmailPromotions = req.EmailPromotions
	s.MeteoriteTimeZone = req.TimeZone
	if err := model.UpdateUserSetting(user.Id, s); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, req)
}

// meteoriteExportMaxRows bounds the usage rows of one data download.
const meteoriteExportMaxRows = 10000

// MeteoriteMeExport is the user's full data download (SettingsScreen, Data and account): the
// account, the keys without their secrets, the usage of the last 90 days, the free-token use and
// the top-ups. It never includes router, channel, group or address fields (D-048).
func MeteoriteMeExport(c *gin.Context) {
	userId := c.GetInt("id")
	user, err := model.GetUserById(userId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	tokens, err := model.GetAllUserTokens(userId, 0, 1000)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	keys := make([]gin.H, 0, len(tokens))
	for _, t := range tokens {
		keys = append(keys, gin.H{"name": t.Name, "created_time": t.CreatedTime, "status": t.Status,
			"key": model.MaskTokenKey(t.Key), "continue_from_balance": t.MeteoriteContinue})
	}
	since := time.Now().Unix() - 90*24*3600
	logs, _, err := model.GetUserLogs(userId, model.LogFilter{Type: model.LogTypeConsume, StartTimestamp: since}, 0, meteoriteExportMaxRows)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	usage := make([]gin.H, 0, len(logs))
	for _, l := range logs {
		row := gin.H{"created_at": l.CreatedAt, "model": l.ModelName, "key": l.TokenName,
			"input_tokens": l.PromptTokens, "output_tokens": l.CompletionTokens,
			"cost_usd": float64(l.Quota) / common.QuotaPerUnit}
		var other map[string]any
		if l.Other != "" && common.UnmarshalJsonStr(l.Other, &other) == nil {
			if v, ok := other["billing_source"]; ok {
				row["paid_from"] = v
			}
			if v, ok := other["meteorite_official_usd"]; ok {
				row["official_price_usd"] = v
			}
		}
		usage = append(usage, row)
	}
	free, err := model.MeteoriteFreeUsageSince(userId, since)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var topups []model.MeteoriteTopup
	if err := model.DB.Where("user_id = ?", userId).Order("id").Find(&topups).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Content-Disposition", `attachment; filename="meteorite-data.json"`)
	common.ApiSuccess(c, gin.H{
		"account":          gin.H{"username": user.Username, "display_name": user.DisplayName, "email": user.Email},
		"keys":             keys,
		"usage_90_days":    usage,
		"free_token_usage": free,
		"topups":           topups,
		"exported_at":      time.Now().Unix(),
	})
}

// MeteoritePublicModelPrices lists, per token-billed model, the price a user is charged and the
// official price with its maker, the maker's price page and the day it was last checked, all in
// USD per 1M tokens, for the model list and its "−{pct}% vs official" (R-056, R-059). The charged
// price includes the model's adjustment (D-072). It holds no personal data.
func MeteoritePublicModelPrices(c *gin.Context) {
	official := ratio_setting.MeteoriteOfficialPrices()
	out := gin.H{}
	for _, p := range model.GetPricing() {
		if p.QuotaType != 0 {
			continue
		}
		ratio, completion, _, _ := setting.MeteoriteAdjustRatios(p.ModelName, p.ModelRatio, p.CompletionRatio, 0, 0)
		input := ratio * 2
		row := gin.H{"input": input, "output": input * completion}
		if o, ok := official[p.ModelName]; ok {
			row["official"] = gin.H{"input": o.Input, "output": o.Output, "vendor": o.Vendor,
				"source_url": o.SourceURL, "as_of": o.AsOf}
		}
		out[p.ModelName] = row
	}
	c.Header("Cache-Control", "public, max-age=300")
	c.JSON(http.StatusOK, gin.H{"success": true, "data": out})
}

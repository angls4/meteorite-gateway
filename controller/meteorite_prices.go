package controller

import (
	"sort"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

// meteorite: the three price layers of a model for the admin screens (D-072): the source price
// from the sync, the default price the gateway bills from before any adjustment, and the signed
// adjustment. Prices are USD per 1M tokens, or USD per request for a fixed price.
type meteoritePrice struct {
	Input       float64  `json:"input"`
	Output      float64  `json:"output"`
	Cache       *float64 `json:"cache,omitempty"`
	CreateCache *float64 `json:"create_cache,omitempty"`
}

type meteoriteModelPrices struct {
	ModelName    string                      `json:"model_name"`
	InChannel    bool                        `json:"in_channel"`
	Billing      string                      `json:"billing"` // token, request or tiered
	Source       *meteoritePrice             `json:"source,omitempty"`
	Default      *meteoritePrice             `json:"default,omitempty"`
	RequestPrice float64                     `json:"request_price,omitempty"`
	Adjustment   setting.MeteoriteAdjustment `json:"adjustment"`
}

func defaultTokenPrice(name string) (*meteoritePrice, bool) {
	ratio, ok, _ := ratio_setting.GetModelRatio(name)
	if !ok {
		return nil, false
	}
	input := ratio * 2
	p := &meteoritePrice{Input: input, Output: input * ratio_setting.GetCompletionRatio(name)}
	if cache, found := ratio_setting.GetCacheRatio(name); found {
		v := input * cache
		p.Cache = &v
	}
	if create, found := ratio_setting.GetCreateCacheRatio(name); found {
		v := input * create
		p.CreateCache = &v
	}
	return p, true
}

func GetMeteoritePrices(c *gin.Context) {
	inChannel := map[string]bool{}
	for _, p := range model.GetPricing() {
		inChannel[p.ModelName] = true
	}
	names := map[string]bool{}
	for name := range inChannel {
		names[name] = true
	}
	var sources map[string]ratio_setting.SourcePrice
	if err := common.UnmarshalJsonStr(ratio_setting.SourcePrice2JSONString(), &sources); err == nil {
		for name := range sources {
			names[name] = true
		}
	}
	var adjustments map[string]setting.MeteoriteAdjustment
	if err := common.UnmarshalJsonStr(setting.MeteoriteAdjustment2JSONString(), &adjustments); err == nil {
		for name := range adjustments {
			names[name] = true
		}
	}
	list := make([]meteoriteModelPrices, 0, len(names))
	prices := ratio_setting.GetModelPriceCopy()
	for name := range names {
		item := meteoriteModelPrices{
			ModelName:  name,
			InChannel:  inChannel[name],
			Billing:    "token",
			Adjustment: setting.MeteoriteAdjustmentOf(name),
		}
		if s, ok := sources[name]; ok {
			src := &meteoritePrice{Input: s.Input, Output: s.Output}
			if s.Cache > 0 {
				src.Cache = &s.Cache
			}
			if s.CreateCache > 0 {
				src.CreateCache = &s.CreateCache
			}
			item.Source = src
		}
		switch {
		case billing_setting.GetBillingMode(name) == billing_setting.BillingModeTieredExpr:
			item.Billing = "tiered"
		case hasPrice(prices, name):
			item.Billing = "request"
			item.RequestPrice = prices[name]
		default:
			if p, ok := defaultTokenPrice(name); ok {
				item.Default = p
			}
		}
		list = append(list, item)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].ModelName < list[j].ModelName })
	common.ApiSuccess(c, list)
}

func hasPrice(prices map[string]float64, name string) bool {
	_, ok := prices[name]
	return ok
}

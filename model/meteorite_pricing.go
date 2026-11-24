package model

import "github.com/QuantumNous/new-api/setting"

// meteorite: the price list shows what a user is charged, which is the default price moved by the
// model's adjustment (D-072). Billing applies the same factors in relay/helper/price.go. The input
// is not changed: it is the shared pricing cache.
func MeteoriteDisplayPricing(items []Pricing) []Pricing {
	shown := make([]Pricing, len(items))
	copy(shown, items)
	for i := range shown {
		p := &shown[i]
		cache, create := 0.0, 0.0
		if p.CacheRatio != nil {
			cache = *p.CacheRatio
		}
		if p.CreateCacheRatio != nil {
			create = *p.CreateCacheRatio
		}
		ratio, completion, cache, create := setting.MeteoriteAdjustRatios(p.ModelName, p.ModelRatio, p.CompletionRatio, cache, create)
		p.ModelRatio, p.CompletionRatio = ratio, completion
		if p.CacheRatio != nil {
			v := cache
			p.CacheRatio = &v
		}
		if p.CreateCacheRatio != nil {
			v := create
			p.CreateCacheRatio = &v
		}
		p.ModelPrice *= setting.MeteoriteInputFactor(p.ModelName)
	}
	return shown
}

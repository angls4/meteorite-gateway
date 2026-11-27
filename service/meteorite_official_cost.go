package service

import (
	"math"

	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
)

// meteoriteRecordOfficialCost writes what the request's tokens would cost at the model's source
// price, the official price from the catalog, as `meteorite_official_usd` on the usage row, so the
// usage page can show the saving against the official price (R-077). It reads the same tokens the
// request was billed for and changes nothing about the charge. A model with no source price, or
// billed per request, gets no figure, and the usage page then shows none.
func meteoriteRecordOfficialCost(relayInfo *relaycommon.RelayInfo, summary *textQuotaSummary, other *model.LogOther) {
	if relayInfo == nil || summary == nil || other == nil || relayInfo.PriceData.UsePrice {
		return
	}
	price, ok := ratio_setting.MeteoriteSourcePrice(summary.ModelName)
	if !ok {
		return
	}
	base := summary.PromptTokens
	if !summary.IsClaudeUsageSemantic {
		base -= summary.CacheTokens + summary.CacheCreationTokens
	}
	base = max(base, 0)
	cachePrice := price.Cache
	if cachePrice <= 0 {
		cachePrice = price.Input
	}
	createPrice := price.CreateCache
	if createPrice <= 0 {
		createPrice = price.Input
	}
	usd := (float64(base)*price.Input +
		float64(summary.CacheTokens)*cachePrice +
		float64(summary.CacheCreationTokens)*createPrice +
		float64(summary.CompletionTokens)*price.Output) / 1_000_000
	if math.IsNaN(usd) || math.IsInf(usd, 0) || usd < 0 {
		return
	}
	other.SetPublic("meteorite_official_usd", math.Round(usd*1e6)/1e6)
}

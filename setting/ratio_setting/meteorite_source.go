package ratio_setting

import (
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// meteorite: the source price of a model, in USD per 1M tokens, written by the price sync from
// the AICostBudget catalog (D-071). It is the default price of a model that has no entry of its
// own in the ratio tables (D-072). Cache prices are optional: 0 means the catalog lists none.
type SourcePrice struct {
	Input       float64 `json:"input"`
	Output      float64 `json:"output"`
	Cache       float64 `json:"cache,omitempty"`
	CreateCache float64 `json:"create_cache,omitempty"`
}

var (
	sourcePrices   = map[string]SourcePrice{}
	sourcePricesMu sync.RWMutex
)

func UpdateSourcePriceByJSONString(jsonStr string) error {
	parsed := map[string]SourcePrice{}
	if jsonStr != "" {
		if err := common.UnmarshalJsonStr(jsonStr, &parsed); err != nil {
			return err
		}
	}
	for name, p := range parsed {
		if p.Input <= 0 || p.Output < 0 || p.Cache < 0 || p.CreateCache < 0 {
			delete(parsed, name)
		}
	}
	sourcePricesMu.Lock()
	sourcePrices = parsed
	sourcePricesMu.Unlock()
	return nil
}

func SourcePrice2JSONString() string {
	sourcePricesMu.RLock()
	defer sourcePricesMu.RUnlock()
	data, err := common.Marshal(sourcePrices)
	if err != nil {
		return "{}"
	}
	return string(data)
}

func getSourcePrice(name string) (SourcePrice, bool) {
	sourcePricesMu.RLock()
	defer sourcePricesMu.RUnlock()
	p, ok := sourcePrices[name]
	return p, ok
}

// sourceModelRatio: a model ratio of 1 is $2 per 1M input tokens.
func sourceModelRatio(name string) (float64, bool) {
	p, ok := getSourcePrice(name)
	if !ok {
		return 0, false
	}
	return p.Input / 2, true
}

func sourceCompletionRatio(name string) (float64, bool) {
	p, ok := getSourcePrice(name)
	if !ok || p.Output <= 0 {
		return 0, false
	}
	return p.Output / p.Input, true
}

func sourceCacheRatio(name string) (float64, bool) {
	p, ok := getSourcePrice(name)
	if !ok || p.Cache <= 0 {
		return 0, false
	}
	return p.Cache / p.Input, true
}

func sourceCreateCacheRatio(name string) (float64, bool) {
	p, ok := getSourcePrice(name)
	if !ok || p.CreateCache <= 0 {
		return 0, false
	}
	return p.CreateCache / p.Input, true
}

// MeteoriteSourcePrice returns a model's source price, the official price from the catalog, for
// figures shown next to a charge such as the saving on a usage row (R-077). meteorite: R-077
func MeteoriteSourcePrice(name string) (SourcePrice, bool) {
	return getSourcePrice(name)
}

// SourcePriceMeta says where a model's source price comes from: the maker, the maker's own price
// page and the day the catalog last checked it, shown beside every "−{pct}% vs official" (R-059).
// meteorite: R-059
type SourcePriceMeta struct {
	Vendor    string `json:"vendor"`
	SourceURL string `json:"source_url,omitempty"`
	AsOf      string `json:"as_of,omitempty"`
}

var (
	sourcePriceMeta   = map[string]SourcePriceMeta{}
	sourcePriceMetaMu sync.RWMutex
)

func UpdateSourcePriceMetaByJSONString(jsonStr string) error {
	parsed := map[string]SourcePriceMeta{}
	if jsonStr != "" {
		if err := common.UnmarshalJsonStr(jsonStr, &parsed); err != nil {
			return err
		}
	}
	sourcePriceMetaMu.Lock()
	sourcePriceMeta = parsed
	sourcePriceMetaMu.Unlock()
	return nil
}

func SourcePriceMeta2JSONString() string {
	sourcePriceMetaMu.RLock()
	defer sourcePriceMetaMu.RUnlock()
	data, err := common.Marshal(sourcePriceMeta)
	if err != nil {
		return "{}"
	}
	return string(data)
}

// MeteoriteOfficialPrices lists every model with a source price, with its source, for the
// public model list.
func MeteoriteOfficialPrices() map[string]struct {
	SourcePrice
	SourcePriceMeta
} {
	sourcePricesMu.RLock()
	defer sourcePricesMu.RUnlock()
	sourcePriceMetaMu.RLock()
	defer sourcePriceMetaMu.RUnlock()
	out := make(map[string]struct {
		SourcePrice
		SourcePriceMeta
	}, len(sourcePrices))
	for name, p := range sourcePrices {
		out[name] = struct {
			SourcePrice
			SourcePriceMeta
		}{p, sourcePriceMeta[name]}
	}
	return out
}

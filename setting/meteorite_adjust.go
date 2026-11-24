package setting

import (
	"fmt"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// meteorite: the price a user pays is the model's default price moved by a signed percentage
// (D-072). A negative percentage is a discount, a positive one a markup, 0 charges the default
// price as it is. The percentage is one number for the whole model or one per price component.
// A model without an entry is charged its default price (0).

// MeteoriteAdjustment is the signed percentage per price component.
type MeteoriteAdjustment struct {
	Input       float64 `json:"input"`
	Output      float64 `json:"output"`
	Cache       float64 `json:"cache"`
	CreateCache float64 `json:"create_cache"`
}

// freeInputFactor stands in for a zero input factor when other components are still charged:
// the other ratios are kept relative to the input ratio, which cannot be zero for that.
const freeInputFactor = 1e-6

var (
	meteoriteAdjustments   = map[string]MeteoriteAdjustment{}
	meteoriteAdjustmentsMu sync.RWMutex
)

func factorOf(percent float64) float64 { return 1 + percent/100 }

// MeteoriteFactors are the multipliers for a model's input, output, cache read and cache write.
func MeteoriteFactors(modelName string) (input, output, cache, createCache float64) {
	meteoriteAdjustmentsMu.RLock()
	a := meteoriteAdjustments[modelName]
	meteoriteAdjustmentsMu.RUnlock()
	return factorOf(a.Input), factorOf(a.Output), factorOf(a.Cache), factorOf(a.CreateCache)
}

// MeteoriteInputFactor is the multiplier used where a model has one price only (a fixed price per
// request, or a tiered expression).
func MeteoriteInputFactor(modelName string) float64 {
	input, _, _, _ := MeteoriteFactors(modelName)
	return input
}

// MeteoriteAdjustRatios applies a model's adjustment to its token ratios. The completion, cache
// and cache write ratios are relative to the input ratio, so they move by their factor divided by
// the input factor.
func MeteoriteAdjustRatios(modelName string, modelRatio, completion, cache, createCache float64) (float64, float64, float64, float64) {
	in, out, cacheF, createF := MeteoriteFactors(modelName)
	if in <= 0 {
		if out <= 0 && cacheF <= 0 && createF <= 0 {
			return 0, completion, cache, createCache
		}
		in = freeInputFactor
	}
	return modelRatio * in, completion * out / in, cache * cacheF / in, createCache * createF / in
}

// UpdateMeteoriteAdjustmentByJSONString replaces the map from the option value. A value is a
// number (the same percentage for every component) or an object with input, output, cache and
// create_cache (a missing one is 0). A percentage below -100 is invalid and the whole option is
// refused.
func UpdateMeteoriteAdjustmentByJSONString(jsonStr string) error {
	parsed := map[string]MeteoriteAdjustment{}
	if jsonStr != "" {
		raw := map[string]any{}
		if err := common.UnmarshalJsonStr(jsonStr, &raw); err != nil {
			return err
		}
		for name, value := range raw {
			var a MeteoriteAdjustment
			switch v := value.(type) {
			case float64:
				a = MeteoriteAdjustment{v, v, v, v}
			case map[string]any:
				a = MeteoriteAdjustment{
					Input: number(v["input"]), Output: number(v["output"]),
					Cache: number(v["cache"]), CreateCache: number(v["create_cache"]),
				}
			default:
				return fmt.Errorf("adjustment of %q must be a number or an object", name)
			}
			for _, p := range []float64{a.Input, a.Output, a.Cache, a.CreateCache} {
				if p < -100 {
					return fmt.Errorf("adjustment of %q is below -100", name)
				}
			}
			parsed[name] = a
		}
	}
	meteoriteAdjustmentsMu.Lock()
	meteoriteAdjustments = parsed
	meteoriteAdjustmentsMu.Unlock()
	return nil
}

func number(v any) float64 {
	f, _ := v.(float64)
	return f
}

func MeteoriteAdjustment2JSONString() string {
	meteoriteAdjustmentsMu.RLock()
	defer meteoriteAdjustmentsMu.RUnlock()
	data, err := common.Marshal(meteoriteAdjustments)
	if err != nil {
		return "{}"
	}
	return string(data)
}

// MeteoriteAdjustmentOf is the signed percentage per component of a model, 0 where there is none.
func MeteoriteAdjustmentOf(modelName string) MeteoriteAdjustment {
	meteoriteAdjustmentsMu.RLock()
	defer meteoriteAdjustmentsMu.RUnlock()
	return meteoriteAdjustments[modelName]
}

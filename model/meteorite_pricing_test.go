package model

import (
	"math"
	"testing"

	"github.com/QuantumNous/new-api/setting"
)

func TestMeteoriteDisplayPricing(t *testing.T) {
	if err := setting.UpdateMeteoriteAdjustmentByJSONString(`{"m-down": -40, "m-mix": {"output": 20}}`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = setting.UpdateMeteoriteAdjustmentByJSONString("") })
	cacheRatio := 0.1
	cache := []Pricing{
		{ModelName: "m-down", ModelRatio: 10, ModelPrice: 2, CompletionRatio: 5, CacheRatio: &cacheRatio},
		{ModelName: "m-mix", ModelRatio: 10, CompletionRatio: 5},
		{ModelName: "other", ModelRatio: 10, ModelPrice: 2, CompletionRatio: 5},
	}
	shown := MeteoriteDisplayPricing(cache)
	if math.Abs(shown[0].ModelRatio-6) > 1e-9 || math.Abs(shown[0].ModelPrice-1.2) > 1e-9 {
		t.Errorf("one number: %v %v", shown[0].ModelRatio, shown[0].ModelPrice)
	}
	if math.Abs(shown[0].ModelRatio*shown[0].CompletionRatio-30) > 1e-9 {
		t.Errorf("output is 40%% off: %v", shown[0].ModelRatio*shown[0].CompletionRatio)
	}
	if math.Abs(shown[1].ModelRatio*shown[1].CompletionRatio-60) > 1e-9 || shown[1].ModelRatio != 10 {
		t.Errorf("output only: %v", shown[1].ModelRatio*shown[1].CompletionRatio)
	}
	if shown[2].ModelRatio != 10 || shown[2].ModelPrice != 2 {
		t.Errorf("no entry is the default price: %v %v", shown[2].ModelRatio, shown[2].ModelPrice)
	}
	if cache[0].ModelRatio != 10 || *cache[0].CacheRatio != 0.1 {
		t.Error("the shared cache must not change")
	}
}

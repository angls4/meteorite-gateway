package setting

import (
	"math"
	"testing"
)

func near(a, b float64) bool { return math.Abs(a-b) < 1e-9 }

func TestAdjustmentOneNumberMovesEveryComponent(t *testing.T) {
	if err := UpdateMeteoriteAdjustmentByJSONString(`{"m": -50}`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = UpdateMeteoriteAdjustmentByJSONString("") })
	in, out, cache, create := MeteoriteAdjustRatios("m", 1, 5, 0.1, 1.25)
	if !near(in, 0.5) || !near(out, 5) || !near(cache, 0.1) || !near(create, 1.25) {
		t.Errorf("the completion, cache and cache write ratios stay relative: %v %v %v %v", in, out, cache, create)
	}
	if in, _, _, _ := MeteoriteAdjustRatios("other", 1, 5, 0.1, 1.25); in != 1 {
		t.Errorf("a model without an entry is charged its default price, got %v", in)
	}
}

func TestAdjustmentPerComponent(t *testing.T) {
	if err := UpdateMeteoriteAdjustmentByJSONString(`{"m": {"input": -20, "output": 10, "cache": -100}}`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = UpdateMeteoriteAdjustmentByJSONString("") })
	in, out, cache, create := MeteoriteAdjustRatios("m", 1, 5, 0.1, 1.25)
	// paid per 1M input tokens: in*2, output: in*completion*2, cache read: in*cache*2
	if !near(in, 0.8) || !near(in*out, 5.5) || !near(in*cache, 0) || !near(in*create, 1.25) {
		t.Errorf("per component: %v %v %v %v", in, in*out, in*cache, in*create)
	}
}

func TestAdjustmentMarkupHasNoUpperLimitAndFreeInputKeepsOutputPriced(t *testing.T) {
	if err := UpdateMeteoriteAdjustmentByJSONString(`{"up": 250, "free-in": {"input": -100}}`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = UpdateMeteoriteAdjustmentByJSONString("") })
	if in, _, _, _ := MeteoriteAdjustRatios("up", 1, 5, 0.1, 1); !near(in, 3.5) {
		t.Errorf("250%% markup: %v", in)
	}
	in, out, _, _ := MeteoriteAdjustRatios("free-in", 1, 5, 0.1, 1)
	if in <= 0 || in > 1e-5 || !near(in*out, 5) {
		t.Errorf("free input must still price the output: %v %v", in, in*out)
	}
}

func TestAdjustmentBelowMinusHundredIsRefused(t *testing.T) {
	if err := UpdateMeteoriteAdjustmentByJSONString(`{"m": -101}`); err == nil {
		t.Error("expected an error")
	}
	if err := UpdateMeteoriteAdjustmentByJSONString(`{"m": "x"}`); err == nil {
		t.Error("expected an error for a string")
	}
}

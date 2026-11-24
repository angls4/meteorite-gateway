package ratio_setting

import (
	"math"
	"testing"
)

func TestSourcePriceIsTheDefaultOfAModelWithoutAnEntry(t *testing.T) {
	if err := UpdateSourcePriceByJSONString(`{"src-only": {"input": 3, "output": 15, "cache": 0.3, "create_cache": 3.75}, "bad": {"input": 0, "output": 1}}`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = UpdateSourcePriceByJSONString("") })
	ratio, ok, _ := GetModelRatio("src-only")
	if !ok || math.Abs(ratio-1.5) > 1e-9 {
		t.Errorf("model ratio: %v %v", ratio, ok)
	}
	if got := GetCompletionRatio("src-only"); math.Abs(got-5) > 1e-9 {
		t.Errorf("completion ratio: %v", got)
	}
	if got, ok := GetCacheRatio("src-only"); !ok || math.Abs(got-0.1) > 1e-9 {
		t.Errorf("cache ratio: %v %v", got, ok)
	}
	if got, ok := GetCreateCacheRatio("src-only"); !ok || math.Abs(got-1.25) > 1e-9 {
		t.Errorf("cache write ratio: %v %v", got, ok)
	}
	if _, ok, _ := GetModelRatio("bad"); ok {
		t.Error("an entry without an input price is dropped")
	}
}

func TestAnEntryInTheRatioTablesBeatsTheSourcePrice(t *testing.T) {
	_ = UpdateSourcePriceByJSONString(`{"both": {"input": 3, "output": 15}}`)
	_ = UpdateModelRatioByJSONString(`{"both": 7}`)
	t.Cleanup(func() {
		_ = UpdateSourcePriceByJSONString("")
		_ = UpdateModelRatioByJSONString("{}")
	})
	if ratio, ok, _ := GetModelRatio("both"); !ok || ratio != 7 {
		t.Errorf("override wins: %v %v", ratio, ok)
	}
}

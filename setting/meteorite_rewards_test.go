package setting

import "testing"

const testTiers = `[{"id":1,"name":"T0","min_topup_usd":0,"daily_tokens":30000},
{"id":2,"name":"T1","min_topup_usd":5,"daily_tokens":150000},
{"id":3,"name":"T2","min_topup_usd":25,"daily_tokens":600000},
{"id":4,"name":"T3","min_topup_usd":100,"daily_tokens":2000000}]`

func TestRewardTierFollowsTheTopupTotal(t *testing.T) {
	if err := UpdateMeteoriteRewardTiersByJSONString(testTiers); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = UpdateMeteoriteRewardTiersByJSONString("") })
	cases := []struct {
		cents int64
		want  string
	}{{0, "T0"}, {499, "T0"}, {500, "T1"}, {2499, "T1"}, {2500, "T2"}, {9999, "T2"}, {10000, "T3"}}
	for _, c := range cases {
		got, ok := RewardTierForTopupCents(c.cents)
		if !ok || got.Name != c.want {
			t.Errorf("%d cents: got %q, want %s", c.cents, got.Name, c.want)
		}
	}
}

func TestNoTierWhenNoneIsSet(t *testing.T) {
	_ = UpdateMeteoriteRewardTiersByJSONString("")
	if _, ok := RewardTierForTopupCents(1000); ok {
		t.Error("no tier is set, so there is no tier")
	}
}

func TestPoolsForAModelAndATier(t *testing.T) {
	pools := `[{"id":1,"name":"Light","shape":"sphere","size_tokens":1000,"models":["m-small"],"tier_ids":[1,2]},
{"id":2,"name":"Heavy","shape":"hole","size_tokens":5000,"models":["m-big","m-small"],"tier_ids":[3]}]`
	if err := UpdateMeteoriteRewardPoolsByJSONString(pools); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = UpdateMeteoriteRewardPoolsByJSONString("") })
	if got := RewardPoolsFor("m-small", 1); len(got) != 1 || got[0].ID != 1 {
		t.Errorf("tier 1, small model: %v", got)
	}
	if got := RewardPoolsFor("m-small", 3); len(got) != 1 || got[0].ID != 2 {
		t.Errorf("tier 3, small model: %v", got)
	}
	if got := RewardPoolsFor("m-big", 1); len(got) != 0 {
		t.Errorf("tier 1 may not use the big model: %v", got)
	}
}

func TestAPoolWithoutASizeIsRefused(t *testing.T) {
	if err := UpdateMeteoriteRewardPoolsByJSONString(`[{"id":1,"name":"x","size_tokens":0}]`); err == nil {
		t.Error("expected an error")
	}
}

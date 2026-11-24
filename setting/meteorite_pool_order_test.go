package setting

import "testing"

func TestOrderPoolsKeepsOnlyListedPoolsInTheGivenOrder(t *testing.T) {
	pools := []RewardPool{{ID: 1, Name: "a"}, {ID: 2, Name: "b"}, {ID: 3, Name: "c"}}
	got := OrderPools(pools, "3,1")
	if len(got) != 2 || got[0].ID != 3 || got[1].ID != 1 {
		t.Fatalf("want pools 3 then 1, got %+v", got)
	}
}

func TestOrderPoolsEmptyListKeepsEveryPool(t *testing.T) {
	pools := []RewardPool{{ID: 1}, {ID: 2}}
	if got := OrderPools(pools, " "); len(got) != 2 {
		t.Fatalf("an empty order must keep every pool, got %+v", got)
	}
}

func TestOrderPoolsIgnoresPoolsThatDoNotCoverTheModel(t *testing.T) {
	pools := []RewardPool{{ID: 1}}
	if got := OrderPools(pools, "9,x,1"); len(got) != 1 || got[0].ID != 1 {
		t.Fatalf("unknown ids must be skipped, got %+v", got)
	}
}

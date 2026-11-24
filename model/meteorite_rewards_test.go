package model

import (
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/setting"
	"gorm.io/gorm"
)

const rewardTestTiers = `[{"id":1,"name":"T0","min_topup_usd":0,"daily_tokens":30000},
{"id":2,"name":"T1","min_topup_usd":5,"daily_tokens":150000},
{"id":3,"name":"T2","min_topup_usd":25,"daily_tokens":600000}]`

func setupRewardTables(t *testing.T) {
	t.Helper()
	if err := DB.AutoMigrate(&MeteoriteTopup{}, &MeteoriteAllowance{}, &MeteoritePoolCounter{}, &MeteoriteFreeUsage{}); err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"meteorite_topups", "meteorite_allowances", "meteorite_pool_counters", "meteorite_free_usages"} {
		DB.Exec("DELETE FROM " + table)
	}
	meteoriteTotals.Range(func(k, _ any) bool { meteoriteTotals.Delete(k); return true })
	if err := setting.UpdateMeteoriteRewardTiersByJSONString(rewardTestTiers); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = setting.UpdateMeteoriteRewardTiersByJSONString("") })
}

func tierName(t *testing.T, user int, now int64) string {
	t.Helper()
	tier, ok, err := MeteoriteTierOf(user, now)
	if err != nil || !ok {
		t.Fatalf("tier: %v %v", ok, err)
	}
	return tier.Name
}

// R-034: a new user is in T0, and 24.99 against 25 sets T1 against T2.
func TestR034TierFollowsTheTopupsOfThirtyDays(t *testing.T) {
	setupRewardTables(t)
	const now = 1_800_000_000
	if got := tierName(t, 1, now); got != "T0" {
		t.Fatalf("a new user: %s", got)
	}
	_, _ = RecordMeteoriteTopup(1, "p1", 24.99, now-100)
	if got := tierName(t, 1, now); got != "T1" {
		t.Fatalf("24.99 USD: %s", got)
	}
	_, _ = RecordMeteoriteTopup(1, "p2", 0.01, now-50)
	if got := tierName(t, 1, now); got != "T2" {
		t.Fatalf("25 USD, set at once by the top-up: %s", got)
	}
}

func TestR034ATopupAgesOutAndIsCountedOnce(t *testing.T) {
	setupRewardTables(t)
	const now = 1_800_000_000
	first, _ := RecordMeteoriteTopup(2, "same", 30, now-10)
	again, _ := RecordMeteoriteTopup(2, "same", 30, now-10)
	if !first || again {
		t.Fatalf("a payment reference counts once: %v %v", first, again)
	}
	if got := tierName(t, 2, now); got != "T2" {
		t.Fatalf("30 USD: %s", got)
	}
	later := int64(now + 31*24*3600)
	meteoriteTotals.Delete(2)
	if got := tierName(t, 2, later); got != "T0" {
		t.Fatalf("after 30 days the tier falls with no job: %s", got)
	}
}

func TestR035DayAndWeekKeysResetAtTheBoundaries(t *testing.T) {
	monday := int64(1_800_000_000) // find the Monday 00:01 UTC at or before it
	monday -= (monday - meteoritePoolWeekOffset) % (7 * 86400)
	if MeteoriteWeekKey(monday-1) == MeteoriteWeekKey(monday) {
		t.Error("the week must change at Monday 00:01 UTC")
	}
	if MeteoriteWeekKey(monday) != MeteoriteWeekKey(monday+7*86400-1) {
		t.Error("the week lasts until the next Monday 00:01 UTC")
	}
	midnight := (int64(1_800_000_000) / 86400) * 86400
	if MeteoriteDayKey(midnight-1) == MeteoriteDayKey(midnight) {
		t.Error("the day must change at 00:00 UTC")
	}
}

func TestR035ANewDayAndAWeekGiveAFullAllowanceAndPool(t *testing.T) {
	setupRewardTables(t)
	pools := []setting.RewardPool{{ID: 1, SizeTokens: 100}}
	now := int64(1_800_000_000)
	if r, ex, err := MeteoriteFreeReserve(1, 50, pools, 50, now); err != nil || r == nil || ex != "" {
		t.Fatalf("first: %v %q %v", r, ex, err)
	}
	if r, ex, _ := MeteoriteFreeReserve(1, 50, pools, 1, now); r != nil || ex != MeteoriteExhaustedAllowance {
		t.Fatalf("the daily allowance is used up: %v %q", r, ex)
	}
	if r, _, _ := MeteoriteFreeReserve(1, 50, pools, 50, now+86400); r == nil {
		t.Fatal("the next UTC day has the full allowance again")
	}
}

func TestR027APoolIsOverdrawnByTheCrossingRequestOnly(t *testing.T) {
	setupRewardTables(t)
	pools := []setting.RewardPool{{ID: 7, SizeTokens: 100}}
	now := int64(1_800_000_000)
	r1, _, _ := MeteoriteFreeReserve(1, 1_000_000, pools, 90, now)
	r2, _, _ := MeteoriteFreeReserve(2, 1_000_000, pools, 50, now) // crosses the end: 140 of 100
	r3, ex, _ := MeteoriteFreeReserve(3, 1_000_000, pools, 1, now)
	if r1 == nil || r2 == nil {
		t.Fatalf("the first two requests are served: %v %v", r1, r2)
	}
	if r2.PoolRemaining != 10 {
		t.Errorf("10 tokens were left before the crossing request: %d", r2.PoolRemaining)
	}
	if r3 != nil || ex != MeteoriteExhaustedPool {
		t.Fatalf("a request after the end is refused naming the pool: %v %q", r3, ex)
	}
	used, _ := MeteoritePoolUsed(7, now)
	if used != 140 {
		t.Errorf("the pool is overdrawn by the one request that crossed its end: %d", used)
	}
}

func TestR027ConcurrentRequestsNeverOverdrawMoreThanOneRequest(t *testing.T) {
	setupRewardTables(t)
	DB.Exec("DELETE FROM meteorite_pool_counters")
	pools := []setting.RewardPool{{ID: 9, SizeTokens: 100}}
	now := int64(1_800_000_000)
	var wg sync.WaitGroup
	for u := 1; u <= 20; u++ {
		wg.Add(1)
		go func(u int) {
			defer wg.Done()
			_, _, _ = MeteoriteFreeReserve(u, 1_000_000, pools, 30, now)
		}(u)
	}
	wg.Wait()
	used, _ := MeteoritePoolUsed(9, now)
	if used > 100+30 {
		t.Errorf("a pool of 100 may be overdrawn by one request of 30 at most, used %d", used)
	}
}

func TestR028SettleCountsTheTokensReallyBilled(t *testing.T) {
	setupRewardTables(t)
	pools := []setting.RewardPool{{ID: 5, SizeTokens: 10_000}}
	now := int64(1_800_000_000)
	r, _, _ := MeteoriteFreeReserve(1, 5000, pools, 200, now)
	if err := MeteoriteFreeSettle(1, r, 1000, now); err != nil { // 880 input + 120 output
		t.Fatal(err)
	}
	a, _ := MeteoriteAllowanceUsed(1, now)
	p, _ := MeteoritePoolUsed(5, now)
	if a != 1000 || p != 1000 {
		t.Errorf("1000 tokens come from the allowance and from the pool: %d %d", a, p)
	}
	var rows int64
	DB.Model(&MeteoriteFreeUsage{}).Where("user_id = ?", 1).Count(&rows)
	if rows != 1 {
		t.Errorf("one usage row of type free: %d", rows)
	}
	r2, _, _ := MeteoriteFreeReserve(1, 5000, pools, 300, now)
	if err := MeteoriteFreeRelease(1, r2); err != nil {
		t.Fatal(err)
	}
	if a, _ = MeteoriteAllowanceUsed(1, now); a != 1000 {
		t.Errorf("a released reservation leaves no trace: %d", a)
	}
}

func countRows(t *testing.T, model any, userId int) int64 {
	t.Helper()
	var n int64
	if err := DB.Unscoped().Model(model).Where("user_id = ?", userId).Count(&n).Error; err != nil {
		t.Fatal(err)
	}
	return n
}

// R-033: deleting an account removes its free token rows, counters, top-up records and free key,
// and leaves everyone else's.
func TestR033DeletingAnAccountRemovesItsFreeTokenData(t *testing.T) {
	setupRewardTables(t)
	DB.Exec("DELETE FROM tokens")
	const now = 1_800_000_000
	for _, user := range []int{1, 2} {
		_, _ = RecordMeteoriteTopup(user, "ref-"+string(rune('a'+user)), 10, now)
		DB.Create(&MeteoriteAllowance{UserId: user, Day: 1, Used: 5})
		DB.Create(&MeteoriteFreeUsage{UserId: user, PoolId: 1, Tokens: 10, CreatedAt: now})
		DB.Create(&Token{UserId: user, Key: "k-free-" + string(rune('a'+user)), Name: "free", MeteoriteKind: MeteoriteKindFree})
		DB.Create(&Token{UserId: user, Key: "k-reg-" + string(rune('a'+user)), Name: "regular"})
	}
	if err := DB.Transaction(func(tx *gorm.DB) error { return meteoriteDeleteUserData(tx, 1) }); err != nil {
		t.Fatal(err)
	}
	for _, m := range []any{&MeteoriteTopup{}, &MeteoriteAllowance{}, &MeteoriteFreeUsage{}} {
		if n := countRows(t, m, 1); n != 0 {
			t.Errorf("user 1 still has %d %T", n, m)
		}
		if n := countRows(t, m, 2); n != 1 {
			t.Errorf("user 2 must keep their %T, has %d", m, n)
		}
	}
	var free int64
	DB.Unscoped().Model(&Token{}).Where("user_id = ? AND meteorite_kind = ?", 1, MeteoriteKindFree).Count(&free)
	if free != 0 {
		t.Error("the free key of user 1 must be gone")
	}
	var regular int64
	DB.Unscoped().Model(&Token{}).Where("user_id = ? AND name = ?", 1, "regular").Count(&regular)
	if regular != 1 {
		t.Error("the regular key is removed with the account by the gateway itself, not by this hook")
	}
}

func TestR033OldFreeUsageRowsArePurged(t *testing.T) {
	setupRewardTables(t)
	const now = 1_800_000_000
	DB.Create(&MeteoriteFreeUsage{UserId: 1, PoolId: 1, Tokens: 1, CreatedAt: now - 100*86400})
	DB.Create(&MeteoriteFreeUsage{UserId: 1, PoolId: 1, Tokens: 1, CreatedAt: now - 10})
	if err := MeteoritePurgeFreeUsage(now - 90*86400); err != nil {
		t.Fatal(err)
	}
	if n := countRows(t, &MeteoriteFreeUsage{}, 1); n != 1 {
		t.Errorf("only the row older than 90 days goes: %d left", n)
	}
}

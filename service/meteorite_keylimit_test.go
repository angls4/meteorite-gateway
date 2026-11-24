package service

import "testing"

func resetKeyMinutes() {
	keyMinutesMu.Lock()
	keyMinutes = map[int]*keyMinute{}
	keyMinutesMu.Unlock()
}

// R-040: the fourth request of a minute is refused, another key is not affected, the next minute
// serves it again.
func TestR040RequestsPerMinute(t *testing.T) {
	resetKeyMinutes()
	const now = int64(6000)
	for i := 0; i < 3; i++ {
		if ok, _, _ := decideKeyLimit(1, 3, 0, now); !ok {
			t.Fatalf("request %d was refused", i+1)
		}
	}
	ok, wait, which := decideKeyLimit(1, 3, 0, now+10)
	if ok || which != "requests" || wait != 50 {
		t.Fatalf("fourth request: ok=%v wait=%d which=%s", ok, wait, which)
	}
	if ok, _, _ := decideKeyLimit(2, 3, 0, now+10); !ok {
		t.Fatal("a second key was limited by the first")
	}
	if ok, _, _ := decideKeyLimit(1, 3, 0, now+60); !ok {
		t.Fatal("the next minute was refused")
	}
}

// R-040: a request after the minute's billed tokens reached the limit is refused; the request that
// crossed the limit was served.
func TestR040TokensPerMinute(t *testing.T) {
	resetKeyMinutes()
	const now = int64(12000)
	if ok, _, _ := decideKeyLimit(1, 0, 1000, now); !ok {
		t.Fatal("first request refused")
	}
	keyMinutesMu.Lock()
	currentKeyMinute(1, now).tokens += 1200
	keyMinutesMu.Unlock()
	ok, _, which := decideKeyLimit(1, 0, 1000, now+1)
	if ok || which != "tokens" {
		t.Fatalf("request over the token limit: ok=%v which=%s", ok, which)
	}
	if ok, _, _ := decideKeyLimit(1, 0, 1000, now+60); !ok {
		t.Fatal("the next minute was refused")
	}
}

// R-040: the override of a key replaces the tier default, with no tier lookup needed.
func TestR040KeyOverrideWins(t *testing.T) {
	rpm, tpm := MeteoriteKeyLimits(5, 7, 0, true, 0)
	if rpm != 5 || tpm != 7 {
		t.Fatalf("limits %d, %d", rpm, tpm)
	}
}

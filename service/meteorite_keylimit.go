package service

import (
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
)

// meteorite: limits of requests and billed tokens per minute for every API key (R-040, D-089).
// The counters live in memory for the current minute; a restart forgets them, which is fine for a
// limit that lasts one minute.

type keyMinute struct {
	minute   int64
	requests int64
	tokens   int64
}

var (
	keyMinutes   = map[int]*keyMinute{}
	keyMinutesMu sync.Mutex
)

func currentKeyMinute(tokenId int, now int64) *keyMinute {
	minute := now / 60
	entry := keyMinutes[tokenId]
	if entry == nil || entry.minute != minute {
		entry = &keyMinute{minute: minute}
		keyMinutes[tokenId] = entry
	}
	return entry
}

// MeteoriteKeyLimits are the limits that apply to a key: its own override, else the default of the
// user's tier, else none; a free key with nothing set keeps the free key rate (R-039).
func MeteoriteKeyLimits(keyRpm, keyTpm, userId int, free bool, now int64) (rpm, tpm int) {
	rpm, tpm = keyRpm, keyTpm
	if rpm == 0 || tpm == 0 {
		if tier, ok, err := model.MeteoriteTierOf(userId, now); err == nil && ok {
			if rpm == 0 {
				rpm = tier.RpmLimit
			}
			if tpm == 0 {
				tpm = tier.TpmLimit
			}
		}
	}
	if rpm == 0 && free {
		rpm = setting.MeteoriteFreeKeyRate()
	}
	return rpm, tpm
}

// decideKeyLimit counts one request for the key and says whether it may go on. When it may not,
// the second value is the seconds until the next minute and the third names the limit.
func decideKeyLimit(tokenId, rpm, tpm int, now int64) (bool, int, string) {
	keyMinutesMu.Lock()
	defer keyMinutesMu.Unlock()
	entry := currentKeyMinute(tokenId, now)
	wait := int(60 - now%60)
	if rpm > 0 && entry.requests >= int64(rpm) {
		return false, wait, "requests"
	}
	if tpm > 0 && entry.tokens >= int64(tpm) {
		return false, wait, "tokens"
	}
	entry.requests++
	return true, 0, ""
}

// MeteoriteKeyLimitCheck is called for every model request made with an API key. It answers false
// with the status, the seconds to wait and the message when the key is over its limit.
func MeteoriteKeyLimitCheck(c *gin.Context) (ok bool, status int, retryAfter int, message string) {
	tokenId := c.GetInt("token_id")
	if tokenId <= 0 {
		return true, 0, 0, ""
	}
	now := time.Now().Unix()
	rpm, tpm := MeteoriteKeyLimits(c.GetInt("meteorite_rpm_limit"), c.GetInt("meteorite_tpm_limit"),
		c.GetInt("id"), c.GetString("meteorite_token_kind") == model.MeteoriteKindFree, now)
	allowed, wait, which := decideKeyLimit(tokenId, rpm, tpm, now)
	if allowed {
		return true, 0, 0, ""
	}
	return false, http.StatusTooManyRequests, wait,
		"This API key reached its limit of " + which + " per minute. Try again in " + strconv.Itoa(wait) + " seconds."
}

// MeteoriteKeyAddTokens adds the billed tokens of a settled request to the key's current minute.
func MeteoriteKeyAddTokens(tokenId int, tokens int64) {
	if tokenId <= 0 || tokens <= 0 {
		return
	}
	keyMinutesMu.Lock()
	defer keyMinutesMu.Unlock()
	currentKeyMinute(tokenId, time.Now().Unix()).tokens += tokens
}

package service

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

// meteoriteStatusURL is the public status page every router-failure message links to (R-080).
const meteoriteStatusURL = "https://meteorite.run/status"

// MeteoriteRoutersFailedMessage is the text of the 503 sent when no router can answer for a model
// (R-079, spec section 12): how many routers were tried, when to try again and the status page.
// It never names a router, a channel or a group (D-048).
func MeteoriteRoutersFailedMessage(acceptLanguage, modelName string, tries int) string {
	wait := int(model.MeteoriteCooldown.Seconds())
	indonesian := strings.HasPrefix(strings.ToLower(strings.TrimSpace(acceptLanguage)), "id")
	if tries == 0 {
		if indonesian {
			return fmt.Sprintf("Belum ada router yang bisa dipakai untuk %s. Coba lagi dalam %d detik · status: %s", modelName, wait, meteoriteStatusURL)
		}
		return fmt.Sprintf("No router can serve %s right now. Try again in %d s · status: %s", modelName, wait, meteoriteStatusURL)
	}
	if indonesian {
		return fmt.Sprintf("Semua router untuk %s sedang gagal setelah %d percobaan. Coba lagi dalam %d detik · status: %s", modelName, tries, wait, meteoriteStatusURL)
	}
	return fmt.Sprintf("Every router for %s is failing after %d tries. Try again in %d s · status: %s", modelName, tries, wait, meteoriteStatusURL)
}

// MeteoriteRoutersFailed replaces the last router's error with the meteorite message once the retry
// loop has run out of routers. Only router failures are replaced: no router left to select, or the
// last attempt's upstream error with a 5xx or 429. A client error (a 4xx the request caused), a
// billing refusal and a body error pass through unchanged.
func MeteoriteRoutersFailed(c *gin.Context, info *relaycommon.RelayInfo, err *types.NewAPIError) *types.NewAPIError {
	if err == nil || info == nil {
		return err
	}
	noRouterLeft := err.GetErrorCode() == types.ErrorCodeGetChannelFailed
	upstreamFailed := info.LastError == err && (err.StatusCode >= http.StatusInternalServerError || err.StatusCode == http.StatusTooManyRequests)
	if !noRouterLeft && !upstreamFailed {
		return err
	}
	tries := len(c.GetStringSlice("use_channel"))
	c.Header("Retry-After", strconv.Itoa(int(model.MeteoriteCooldown.Seconds())))
	message := MeteoriteRoutersFailedMessage(c.GetHeader("Accept-Language"), info.OriginModelName, tries)
	return types.NewErrorWithStatusCode(errors.New(message), err.GetErrorCode(), http.StatusServiceUnavailable, types.ErrOptionWithSkipRetry())
}

// MeteoriteKeyInvalidMessage is the text of the 401 for a key the gateway does not accept (R-079):
// what failed, how to fix it and where. It says "key", the word the dashboard uses, and keeps the
// same text for an unknown, revoked or inactive key so the reply tells nothing about which.
func MeteoriteKeyInvalidMessage(acceptLanguage string) string {
	url := strings.TrimRight(system_setting.ServerAddress, "/") + "/keys"
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(acceptLanguage)), "id") {
		return "Kunci API tidak dikenal, sudah dicabut, atau tidak aktif. Buat kunci baru lalu ganti di tool kamu: " + url
	}
	return "This API key is not recognised, was revoked or is not active. Create a new key and put it in your tool: " + url
}

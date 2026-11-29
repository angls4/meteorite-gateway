package controller

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
)

// meteorite: QRIS top-up runs in the verification backend (D-156). The gateway has already signed
// the user in, so it calls the backend with the shared internal token and the user id. The user's
// own token never leaves the gateway.

var errMeteoriteQrisOff = errors.New("qris top-up is not set up")

var meteoriteQrisClient = &http.Client{Timeout: 20 * time.Second}

// meteoriteBackendCall sends one request to the backend for a user and returns its status and body.
// userId 0 is used only for the public rate, which does not depend on the user.
func meteoriteBackendCall(method, path string, userId int, body []byte) (int, []byte, error) {
	base := strings.TrimRight(common.GetEnvOrDefaultString("METEORITE_BACKEND_URL", ""), "/")
	token := common.GetEnvOrDefaultString("METEORITE_INTERNAL_TOKEN", "")
	if base == "" || token == "" {
		return 0, nil, errMeteoriteQrisOff
	}
	req, err := http.NewRequest(method, base+path, bytes.NewReader(body))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("X-Gateway-User", strconv.Itoa(userId))
	if len(body) > 0 {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := meteoriteQrisClient.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	out, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return 0, nil, err
	}
	return resp.StatusCode, out, nil
}

// meteoriteQrisRelay forwards a signed-in user's request and passes the backend's answer through.
func meteoriteQrisRelay(c *gin.Context, method, path string, body []byte) {
	status, out, err := meteoriteBackendCall(method, path, c.GetInt("id"), body)
	if errors.Is(err, errMeteoriteQrisOff) {
		c.JSON(http.StatusServiceUnavailable, gin.H{"success": false, "message": "QRIS top-up is not available yet."})
		return
	}
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"success": false, "message": "The payment service could not be reached. Try again in a moment."})
		return
	}
	c.Data(status, "application/json; charset=utf-8", out)
}

// MeteoriteQrisStart creates a QRIS top-up of amount_usd for the signed-in user.
func MeteoriteQrisStart(c *gin.Context) {
	var req struct {
		AmountUSD int `json:"amount_usd"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.AmountUSD <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Enter a whole USD amount."})
		return
	}
	body, err := json.Marshal(map[string]int{"amount_usd": req.AmountUSD})
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Enter a whole USD amount."})
		return
	}
	meteoriteQrisRelay(c, http.MethodPost, "/topup/api/qris", body)
}

// MeteoriteQrisStatus returns one of the signed-in user's QRIS top-ups.
func MeteoriteQrisStatus(c *gin.Context) {
	meteoriteQrisRelay(c, http.MethodGet, "/topup/api/qris/"+url.PathEscape(c.Param("id")), nil)
}

// MeteoriteQrisPending lists the signed-in user's QRIS top-ups still waiting for payment.
func MeteoriteQrisPending(c *gin.Context) {
	meteoriteQrisRelay(c, http.MethodGet, "/topup/api/qris/pending", nil)
}

// MeteoriteQrisRate returns the rupiah per USD the admin set.
func MeteoriteQrisRate(c *gin.Context) {
	meteoriteQrisRelay(c, http.MethodGet, "/topup/api/rate", nil)
}

// MeteoriteTopupMethods says which top-up methods the backend has set up (QRIS through Tako, crypto
// through ATLOS, and the test top-up page on staging), so the wallet offers only those.
type MeteoriteTopupMethods struct {
	Qris   bool `json:"qris"`
	Crypto bool `json:"crypto"`
	Test   bool `json:"test"`
}

var meteoriteQrisRateCache struct {
	sync.Mutex
	value   int
	methods *MeteoriteTopupMethods
	at      time.Time
}

// meteoriteTopupInfo is the current rupiah rate and the set-up methods, cached for a minute. It
// returns 0 and nil when the backend cannot say: the wallet then shows no rupiah amount and keeps
// both methods.
func meteoriteTopupInfo() (int, *MeteoriteTopupMethods) {
	c := &meteoriteQrisRateCache
	c.Lock()
	defer c.Unlock()
	if time.Since(c.at) < time.Minute {
		return c.value, c.methods
	}
	// A failed lookup is cached too, so a down backend does not slow every status request.
	c.value, c.methods, c.at = 0, nil, time.Now()
	status, out, err := meteoriteBackendCall(http.MethodGet, "/topup/api/rate", 0, nil)
	if err != nil || status != http.StatusOK {
		return 0, nil
	}
	var info struct {
		IdrPerUSD int                    `json:"idr_per_usd"`
		Methods   *MeteoriteTopupMethods `json:"methods"`
	}
	if err := json.Unmarshal(out, &info); err != nil {
		return 0, nil
	}
	c.value, c.methods = info.IdrPerUSD, info.Methods
	return c.value, c.methods
}

// MeteoriteQrisRateValue is the current rupiah rate for the public status (D-156).
func MeteoriteQrisRateValue() int {
	rate, _ := meteoriteTopupInfo()
	return rate
}

// MeteoriteTopupMethodsValue is the set-up top-up methods for the public status, or nil when unknown.
func MeteoriteTopupMethodsValue() *MeteoriteTopupMethods {
	_, methods := meteoriteTopupInfo()
	return methods
}

// MeteoriteCryptoStart creates a crypto top-up of amount_usd for the signed-in user (D-106). The
// backend makes the ATLOS invoice and returns its payment link.
func MeteoriteCryptoStart(c *gin.Context) {
	var req struct {
		AmountUSD float64 `json:"amount_usd"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.AmountUSD <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Enter a USD amount."})
		return
	}
	body, err := json.Marshal(map[string]float64{"amount_usd": req.AmountUSD})
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Enter a USD amount."})
		return
	}
	meteoriteQrisRelay(c, http.MethodPost, "/topup/api/crypto", body)
}

// MeteoriteTopupHistory lists the signed-in user's top-ups, newest first, for the wallet's history
// (D-160): offset and limit pass through as numbers only.
func MeteoriteTopupHistory(c *gin.Context) {
	offset, _ := strconv.Atoi(c.DefaultQuery("offset", "0"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "10"))
	path := fmt.Sprintf("/topup/api/history?offset=%d&limit=%d", max(offset, 0), min(max(limit, 1), 50))
	meteoriteQrisRelay(c, http.MethodGet, path, nil)
}

// MeteoriteCryptoCancel cancels the signed-in user's pending crypto top-up: the backend cancels the
// ATLOS invoice, so its payment link takes no more payments.
func MeteoriteCryptoCancel(c *gin.Context) {
	meteoriteQrisRelay(c, http.MethodPost, "/topup/api/crypto/"+url.PathEscape(c.Param("id"))+"/cancel", nil)
}

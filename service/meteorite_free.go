package service

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

// meteorite: free keys (R-027, R-028, D-081). A free key draws on the user's daily allowance and
// on a pool, never on the balance, unless the key's switch "when the allowance is used up,
// continue from the balance" is on. A regular key draws on the balance only and never on a pool.

// FreeFunding is the funding source of a free key request. The tokens are reserved when the
// request starts and replaced by the tokens really billed when it settles.
type FreeFunding struct {
	userId              int
	res                 *model.MeteoriteFreeReservation
	continueFromBalance bool
	settled             bool
}

func (f *FreeFunding) Source() string         { return BillingSourceFree }
func (f *FreeFunding) PreConsume(_ int) error { return nil }
func (f *FreeFunding) Settle(_ int) error     { return nil }
func (f *FreeFunding) Refund() error {
	if f.res == nil || f.settled {
		return nil
	}
	return model.MeteoriteFreeRelease(f.userId, f.res)
}

func meteoriteTopupURL() string {
	return strings.TrimRight(system_setting.ServerAddress, "/") + "/topup"
}

// meteoriteWIB is the time zone shown in the refusal until an account has its own (spec section 6).
var meteoriteWIB = time.FixedZone("WIB", 7*3600)

// meteoriteOutOfFreeMessage is the text of the 402 for a key with continue off (R-004, R-003):
// what ran out, when it comes back in WIB, and the two ways to keep going with the dashboard link.
// poolRefill is the soonest refill of the pools tried (R-088), 0 when none of them refills again.
func meteoriteOutOfFreeMessage(acceptLanguage, modelName, exhausted string, now, poolRefill int64) string {
	indonesian := strings.HasPrefix(strings.ToLower(strings.TrimSpace(acceptLanguage)), "id")
	url := strings.TrimRight(system_setting.ServerAddress, "/") + "/keys"
	if exhausted == model.MeteoriteExhaustedPool {
		if indonesian {
			until := "sudah habis"
			if poolRefill > 0 {
				until = "habis sampai " + meteoriteDateID(time.Unix(poolRefill, 0).In(meteoriteWIB)) + " (WIB)"
			}
			return fmt.Sprintf("Pool gratis untuk %s %s. Supaya bisa lanjut, top-up mulai USD 2 lewat QRIS atau USD 1 lewat kripto, atau nyalakan \"lanjut pakai saldo\" untuk kunci ini: %s", modelName, until, url)
		}
		until := "is used up"
		if poolRefill > 0 {
			until = "is used up until " + time.Unix(poolRefill, 0).In(meteoriteWIB).Format("Mon 2 Jan 15:04") + " (WIB)"
		}
		return fmt.Sprintf("The free pool for %s %s. To keep going, top up from USD 2 by QRIS or USD 1 by crypto, or turn on \"continue from balance\" for this key: %s", modelName, until, url)
	}
	reset := time.Unix(model.MeteoriteNextDayStart(now), 0).In(meteoriteWIB)
	if indonesian {
		return fmt.Sprintf("Token gratis hari ini sudah habis. Reset pukul %s (WIB). Supaya bisa lanjut, top-up mulai USD 2 lewat QRIS atau USD 1 lewat kripto, atau nyalakan \"lanjut pakai saldo\" untuk kunci ini: %s", reset.Format("15:04"), url)
	}
	return fmt.Sprintf("Free tokens for today are used up. They reset at %s (WIB). To keep going, top up from USD 2 by QRIS or USD 1 by crypto, or turn on \"continue from balance\" for this key: %s", reset.Format("15:04"), url)
}

var (
	meteoriteDaysID   = [...]string{"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"}
	meteoriteMonthsID = [...]string{"Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"}
)

// meteoriteDateID writes a time as "Senin 1 Des 07:01", since Go formats names only in English.
func meteoriteDateID(t time.Time) string {
	return fmt.Sprintf("%s %d %s %s", meteoriteDaysID[t.Weekday()], t.Day(), meteoriteMonthsID[t.Month()-1], t.Format("15:04"))
}

// meteoriteNotCoveredMessage is the 402 for a model that no pool of a continue-off key covers (R-046).
func meteoriteNotCoveredMessage(acceptLanguage, modelName string) string {
	url := strings.TrimRight(system_setting.ServerAddress, "/") + "/keys"
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(acceptLanguage)), "id") {
		return fmt.Sprintf("%s tidak termasuk token gratis. Nyalakan 'lanjut pakai saldo' untuk kunci ini: %s", modelName, url)
	}
	return fmt.Sprintf("%s is not covered by free tokens. Turn on 'continue from balance' for this key: %s", modelName, url)
}

func meteoriteFreeRefusal(status int, message string) *types.NewAPIError {
	return types.NewErrorWithStatusCode(errors.New(message), types.ErrorCodeInsufficientUserQuota, status,
		types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
}

func newMeteoriteFreeBillingSession(c *gin.Context, relayInfo *relaycommon.RelayInfo, preConsumedQuota int) (*BillingSession, *types.NewAPIError) {
	now := time.Now().Unix()
	continueFromBalance := c.GetBool("meteorite_token_continue")
	tier, ok, err := model.MeteoriteTierOf(relayInfo.UserId, now)
	if err != nil {
		return nil, types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
	}
	pools := []setting.RewardPool(nil)
	if ok {
		pools = setting.RewardPoolsFor(relayInfo.GetBillingModelName(), tier.ID)
	}
	pools = setting.OrderPools(pools, c.GetString("meteorite_pool_order"))
	if len(pools) == 0 {
		if continueFromBalance {
			// No free tokens apply to this model for this key and the key may use the balance.
			c.Set("meteorite_free_fallback", true)
			return NewBillingSession(c, relayInfo, preConsumedQuota)
		}
		// UX ledger R-046: with continue off the balance is never charged.
		return nil, meteoriteFreeRefusal(http.StatusPaymentRequired,
			meteoriteNotCoveredMessage(c.GetHeader("Accept-Language"), relayInfo.GetBillingModelName()))
	}
	est := int64(max(1, relayInfo.GetEstimatePromptTokens()))
	res, exhausted, err := model.MeteoriteFreeReserve(relayInfo.UserId, tier.DailyTokens, pools, est, now)
	if err != nil {
		return nil, types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithSkipRetry())
	}
	if res == nil {
		if continueFromBalance {
			// The key continues from the balance: this request is billed like a regular one.
			c.Set("meteorite_free_fallback", true)
			return NewBillingSession(c, relayInfo, preConsumedQuota)
		}
		return nil, meteoriteFreeRefusal(http.StatusPaymentRequired,
			meteoriteOutOfFreeMessage(c.GetHeader("Accept-Language"), relayInfo.GetBillingModelName(), exhausted, now,
				setting.EarliestRefill(pools, now)))
	}
	session := &BillingSession{
		relayInfo: relayInfo,
		funding:   &FreeFunding{userId: relayInfo.UserId, res: res, continueFromBalance: continueFromBalance},
	}
	if apiErr := session.preConsume(c, preConsumedQuota); apiErr != nil {
		_ = model.MeteoriteFreeRelease(relayInfo.UserId, res)
		return nil, apiErr
	}
	return session, nil
}

// meteoriteSettleFree replaces the reserved tokens by the tokens really billed. With the switch
// on, the tokens beyond what was left of the allowance or the pool are charged from the balance.
func meteoriteSettleFree(relayInfo *relaycommon.RelayInfo, actualQuota int) error {
	session, ok := relayInfo.Billing.(*BillingSession)
	if !ok {
		return nil
	}
	free, ok := session.funding.(*FreeFunding)
	if !ok || free.res == nil || free.settled {
		return nil
	}
	tokens := int64(relayInfo.MeteoriteBilledTokens)
	if tokens <= 0 {
		tokens = free.res.Reserved
	}
	taken, overflow := tokens, int64(0)
	if free.continueFromBalance {
		taken = min(tokens, free.res.AllowanceRemaining, free.res.PoolRemaining)
		overflow = tokens - taken
	}
	if err := model.MeteoriteFreeSettle(free.userId, free.res, taken, time.Now().Unix()); err != nil {
		return err
	}
	free.settled = true
	if overflow > 0 && actualQuota > 0 {
		charge := int(float64(actualQuota) * float64(overflow) / float64(tokens))
		return model.DecreaseUserQuota(free.userId, charge, false)
	}
	return nil
}

package model

import (
	"math"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/setting"
	"gorm.io/gorm/clause"
)

// meteorite: the top-ups of a user and the tier they set (D-083). The verification backend tells
// the gateway about each successful top-up. The tier is the one whose threshold the sum of the
// last 30 days reaches. No job recomputes it: the sum is read when a request needs it, kept for a
// few seconds, and forgotten at once when a top-up lands.

type MeteoriteTopup struct {
	Id          int    `json:"id" gorm:"primaryKey"`
	UserId      int    `json:"user_id" gorm:"index;not null"`
	PaymentRef  string `json:"payment_ref" gorm:"type:varchar(64);uniqueIndex;not null"`
	AmountCents int64  `json:"amount_cents" gorm:"not null"`
	CreatedAt   int64  `json:"created_at" gorm:"index;not null"`
}

func (MeteoriteTopup) TableName() string { return "meteorite_topups" }

const (
	meteoriteTierWindow   = 30 * 24 * 3600
	meteoriteTierCacheTTL = 30 // seconds
)

type meteoriteTotalEntry struct {
	cents int64
	until int64
}

var meteoriteTotals sync.Map // user id -> meteoriteTotalEntry

// RecordMeteoriteTopup stores a top-up once per payment reference; a second call with the same
// reference changes nothing. It reports whether a new row was stored.
func RecordMeteoriteTopup(userId int, ref string, amountUSD float64, at int64) (bool, error) {
	row := MeteoriteTopup{
		UserId:      userId,
		PaymentRef:  ref,
		AmountCents: int64(math.Round(amountUSD * 100)),
		CreatedAt:   at,
	}
	res := DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
	if res.Error != nil {
		return false, res.Error
	}
	meteoriteTotals.Delete(userId)
	return res.RowsAffected > 0, nil
}

// MeteoriteTopupTotalCents is the sum of the user's top-ups in the 30 days before now.
func MeteoriteTopupTotalCents(userId int, now int64) (int64, error) {
	if cached, ok := meteoriteTotals.Load(userId); ok {
		if entry := cached.(meteoriteTotalEntry); entry.until > now {
			return entry.cents, nil
		}
	}
	var total int64
	err := DB.Model(&MeteoriteTopup{}).
		Where("user_id = ? AND created_at > ?", userId, now-meteoriteTierWindow).
		Select("COALESCE(SUM(amount_cents), 0)").Scan(&total).Error
	if err != nil {
		return 0, err
	}
	meteoriteTotals.Store(userId, meteoriteTotalEntry{cents: total, until: now + meteoriteTierCacheTTL})
	return total, nil
}

// MeteoriteTierOf is the user's tier now; false when no tier is set.
func MeteoriteTierOf(userId int, now int64) (setting.RewardTier, bool, error) {
	total, err := MeteoriteTopupTotalCents(userId, now)
	if err != nil {
		return setting.RewardTier{}, false, err
	}
	tier, ok := setting.RewardTierForTopupCents(total)
	return tier, ok, nil
}

func meteoriteNow() int64 { return time.Now().Unix() }

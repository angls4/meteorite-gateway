package model

import (
	"errors"
	"time"

	"github.com/QuantumNous/new-api/common"

	"github.com/QuantumNous/new-api/setting"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// meteorite: the counters of free tokens (D-081, R-027, R-028, R-035). A user's allowance counter
// is kept per UTC day and a pool's counter per period of its schedule (R-088, D-155; the column is
// still named week), so the reset needs no job: a new day or period is a new row. Tokens are reserved with a conditional
// update ("used is still below the limit"), so a pool or an allowance can be overdrawn by the one
// request that crosses its end and by no other.

type MeteoriteAllowance struct {
	UserId int   `gorm:"primaryKey;autoIncrement:false"`
	Day    int64 `gorm:"primaryKey;autoIncrement:false"`
	Used   int64 `gorm:"not null"`
}

func (MeteoriteAllowance) TableName() string { return "meteorite_allowances" }

type MeteoritePoolCounter struct {
	PoolId int   `gorm:"primaryKey;autoIncrement:false"`
	Week   int64 `gorm:"primaryKey;autoIncrement:false"`
	Used   int64 `gorm:"not null"`
}

func (MeteoritePoolCounter) TableName() string { return "meteorite_pool_counters" }

// MeteoriteFreeUsage is one use of free tokens: the usage row of type free.
type MeteoriteFreeUsage struct {
	Id        int   `gorm:"primaryKey"`
	UserId    int   `gorm:"index;not null"`
	PoolId    int   `gorm:"index;not null"`
	Tokens    int64 `gorm:"not null"`
	CreatedAt int64 `gorm:"index;not null"`
}

func (MeteoriteFreeUsage) TableName() string { return "meteorite_free_usages" }

// The first Monday after the epoch at 00:01 UTC: 1970-01-05 00:01:00.
const meteoritePoolWeekOffset = 4*86400 + 60

func MeteoriteDayKey(now int64) int64 { return now / 86400 }

// MeteoriteWeekKey is the week number pool counters were kept under before schedules (R-016); a pool
// saved without a start still uses it through RewardPool.PeriodKey.
func MeteoriteWeekKey(now int64) int64 {
	if now < meteoritePoolWeekOffset {
		return 0
	}
	return (now - meteoritePoolWeekOffset) / (7 * 86400)
}

// MeteoriteNextDayStart is the Unix time at which the allowance counter starts over (00:00 UTC).
func MeteoriteNextDayStart(now int64) int64 { return (MeteoriteDayKey(now) + 1) * 86400 }

// Which counter ran out.
const (
	MeteoriteExhaustedAllowance = "allowance"
	MeteoriteExhaustedPool      = "pool"
)

type MeteoriteFreeReservation struct {
	PoolId             int
	Day                int64
	Week               int64
	Reserved           int64
	AllowanceRemaining int64 // before this request
	PoolRemaining      int64 // before this request
}

var errMeteoriteRollback = errors.New("meteorite: nothing reserved")

// MeteoriteFreeReserve takes est tokens from the user's allowance and from the first pool with
// room, in one transaction. exhausted is "allowance" or "pool" when nothing could be reserved.
func MeteoriteFreeReserve(userId int, allowance int64, pools []setting.RewardPool, est int64, now int64) (*MeteoriteFreeReservation, string, error) {
	day := MeteoriteDayKey(now)
	var out *MeteoriteFreeReservation
	exhausted := ""
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).
			Create(&MeteoriteAllowance{UserId: userId, Day: day}).Error; err != nil {
			return err
		}
		res := tx.Exec("UPDATE meteorite_allowances SET used = used + ? WHERE user_id = ? AND day = ? AND used < ?",
			est, userId, day, allowance)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			exhausted = MeteoriteExhaustedAllowance
			return errMeteoriteRollback
		}
		var allowUsed int64
		if err := tx.Model(&MeteoriteAllowance{}).Where("user_id = ? AND day = ?", userId, day).
			Select("used").Scan(&allowUsed).Error; err != nil {
			return err
		}
		for _, pool := range pools {
			week := pool.PeriodKey(now)
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).
				Create(&MeteoritePoolCounter{PoolId: pool.ID, Week: week}).Error; err != nil {
				return err
			}
			res := tx.Exec("UPDATE meteorite_pool_counters SET used = used + ? WHERE pool_id = ? AND week = ? AND used < ?",
				est, pool.ID, week, pool.SizeTokens)
			if res.Error != nil {
				return res.Error
			}
			if res.RowsAffected == 0 {
				continue
			}
			var poolUsed int64
			if err := tx.Model(&MeteoritePoolCounter{}).Where("pool_id = ? AND week = ?", pool.ID, week).
				Select("used").Scan(&poolUsed).Error; err != nil {
				return err
			}
			out = &MeteoriteFreeReservation{
				PoolId:             pool.ID,
				Day:                day,
				Week:               week,
				Reserved:           est,
				AllowanceRemaining: allowance - (allowUsed - est),
				PoolRemaining:      pool.SizeTokens - (poolUsed - est),
			}
			return nil
		}
		exhausted = MeteoriteExhaustedPool
		return errMeteoriteRollback
	})
	if errors.Is(err, errMeteoriteRollback) {
		return nil, exhausted, nil
	}
	if err != nil {
		return nil, "", err
	}
	return out, "", nil
}

func meteoriteAdd(tx *gorm.DB, table, where string, delta int64, args ...any) error {
	args = append([]any{delta, delta}, args...)
	return tx.Exec("UPDATE "+table+" SET used = CASE WHEN used + ? < 0 THEN 0 ELSE used + ? END WHERE "+where, args...).Error
}

// MeteoriteFreeSettle replaces the reserved tokens by the tokens really taken from the free
// allowance and the pool, and writes the usage row. taken may be above the reservation.
func MeteoriteFreeSettle(userId int, r *MeteoriteFreeReservation, taken int64, now int64) error {
	delta := taken - r.Reserved
	return DB.Transaction(func(tx *gorm.DB) error {
		if delta != 0 {
			if err := meteoriteAdd(tx, "meteorite_allowances", "user_id = ? AND day = ?", delta, userId, r.Day); err != nil {
				return err
			}
			if err := meteoriteAdd(tx, "meteorite_pool_counters", "pool_id = ? AND week = ?", delta, r.PoolId, r.Week); err != nil {
				return err
			}
		}
		return tx.Create(&MeteoriteFreeUsage{UserId: userId, PoolId: r.PoolId, Tokens: taken, CreatedAt: now}).Error
	})
}

// MeteoriteFreeRelease gives the reserved tokens back when the request failed.
func MeteoriteFreeRelease(userId int, r *MeteoriteFreeReservation) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := meteoriteAdd(tx, "meteorite_allowances", "user_id = ? AND day = ?", -r.Reserved, userId, r.Day); err != nil {
			return err
		}
		return meteoriteAdd(tx, "meteorite_pool_counters", "pool_id = ? AND week = ?", -r.Reserved, r.PoolId, r.Week)
	})
}

// MeteoriteAllowanceUsed is what the user has taken from today's allowance.
func MeteoriteAllowanceUsed(userId int, now int64) (int64, error) {
	var used int64
	err := DB.Model(&MeteoriteAllowance{}).Where("user_id = ? AND day = ?", userId, MeteoriteDayKey(now)).
		Select("COALESCE(SUM(used), 0)").Scan(&used).Error
	return used, err
}

// MeteoritePoolUsed is what has been taken from a pool in its current period (R-088). A pool not in
// the settings is read under the legacy week number.
func MeteoritePoolUsed(poolId int, now int64) (int64, error) {
	key := MeteoriteWeekKey(now)
	for _, p := range setting.MeteoriteAllRewardPools() {
		if p.ID == poolId {
			key = p.PeriodKey(now)
			break
		}
	}
	var used int64
	err := DB.Model(&MeteoritePoolCounter{}).Where("pool_id = ? AND week = ?", poolId, key).
		Select("COALESCE(SUM(used), 0)").Scan(&used).Error
	return used, err
}

// MeteoriteHourStats is the free token use of one pool in the hour before now: tokens, requests
// and distinct users.
func MeteoriteHourStats(poolId int, now int64, tokens, requests, users *int64) error {
	row := struct{ Tokens, Requests, Users int64 }{}
	err := DB.Model(&MeteoriteFreeUsage{}).
		Select("COALESCE(SUM(tokens), 0) AS tokens, COUNT(*) AS requests, COUNT(DISTINCT user_id) AS users").
		Where("pool_id = ? AND created_at > ?", poolId, now-3600).Scan(&row).Error
	*tokens, *requests, *users = row.Tokens, row.Requests, row.Users
	return err
}

// MeteoritePoolTotals is what a pool gave over the usage rows still kept (R-025: 90 days): the tokens,
// the distinct users and the first use, for the snapshot taken when a pool ends (D-153).
func MeteoritePoolTotals(poolId int) (tokens, users, firstAt int64, err error) {
	row := struct{ Tokens, Users, FirstAt int64 }{}
	err = DB.Model(&MeteoriteFreeUsage{}).
		Select("COALESCE(SUM(tokens), 0) AS tokens, COUNT(DISTINCT user_id) AS users, COALESCE(MIN(created_at), 0) AS first_at").
		Where("pool_id = ?", poolId).Scan(&row).Error
	return row.Tokens, row.Users, row.FirstAt, err
}

// ErrMeteoritePoolNotFound and ErrMeteoritePoolEnded are the refusals of MeteoriteEndPool.
var (
	ErrMeteoritePoolNotFound = errors.New("pool not found")
	ErrMeteoritePoolEnded    = errors.New("pool already ended")
)

// MeteoriteEndPool ends a pool at a time (D-153, R-088): it stops giving tokens and stays in the list
// with its dates and a snapshot of the tokens it gave and the distinct users who used it.
func MeteoriteEndPool(id int, at int64) (setting.RewardPool, error) {
	pools := setting.MeteoriteAllRewardPools()
	i := -1
	for j, p := range pools {
		if p.ID == id {
			i = j
			break
		}
	}
	if i < 0 {
		return setting.RewardPool{}, ErrMeteoritePoolNotFound
	}
	if pools[i].Ended() {
		return setting.RewardPool{}, ErrMeteoritePoolEnded
	}
	tokens, users, firstAt, err := MeteoritePoolTotals(id)
	if err != nil {
		return setting.RewardPool{}, err
	}
	if pools[i].StartedAt == 0 {
		pools[i].StartedAt = firstAt
		if pools[i].StartedAt == 0 {
			pools[i].StartedAt = at
		}
	}
	pools[i].EndedAt = at
	pools[i].GivenTokens = tokens
	pools[i].GivenUsers = users
	raw, err := common.Marshal(pools)
	if err != nil {
		return setting.RewardPool{}, err
	}
	if err := UpdateOption("MeteoriteRewardPools", string(raw)); err != nil {
		return setting.RewardPool{}, err
	}
	return pools[i], nil
}

// MeteoriteEndDuePools runs for the life of the process and, every minute, ends the pools whose end
// passed, at their end time, so they move to the past pools with their snapshot (R-088). The pools
// already stop giving tokens at their end without it.
func MeteoriteEndDuePools() {
	for {
		time.Sleep(time.Minute)
		for _, p := range setting.MeteoriteDueRewardPools() {
			if _, err := MeteoriteEndPool(p.ID, p.EndsAt); err != nil && !errors.Is(err, ErrMeteoritePoolEnded) {
				common.SysError("meteorite: ending pool " + p.Name + ": " + err.Error())
			}
		}
	}
}

// meteoriteDeleteUserData removes what the rewards mechanism holds about a user: top-up records,
// allowance counters, free usage rows and the free key (R-033).
func meteoriteDeleteUserData(tx *gorm.DB, userId int) error {
	for _, m := range []any{&MeteoriteTopup{}, &MeteoriteAllowance{}, &MeteoriteFreeUsage{}} {
		if err := tx.Where("user_id = ?", userId).Delete(m).Error; err != nil {
			return err
		}
	}
	return tx.Unscoped().Where("user_id = ? AND meteorite_kind = ?", userId, MeteoriteKindFree).Delete(&Token{}).Error
}

// MeteoriteFreeUsageSince lists a user's free usage rows from a time on, for the data download.
func MeteoriteFreeUsageSince(userId int, since int64) ([]MeteoriteFreeUsage, error) {
	var rows []MeteoriteFreeUsage
	err := DB.Where("user_id = ? AND created_at > ?", userId, since).Order("id").Find(&rows).Error
	return rows, err
}

// MeteoritePurgeFreeUsage deletes free usage rows older than a time, with the request metadata
// purge (R-033).
func MeteoritePurgeFreeUsage(before int64) error {
	return DB.Where("created_at < ?", before).Delete(&MeteoriteFreeUsage{}).Error
}

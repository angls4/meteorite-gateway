package model

import (
	"crypto/sha256"
	"encoding/hex"
	"time"

	"github.com/QuantumNous/new-api/setting"
)

// meteorite: at most three sign-ups per source address per day (R-029). Only a hash of the
// address is kept, with the time, and rows older than a day are deleted when a new one is added.

type MeteoriteSignup struct {
	Id        int    `gorm:"primaryKey"`
	AddrHash  string `gorm:"type:varchar(64);index;not null"`
	CreatedAt int64  `gorm:"index;not null"`
}

func (MeteoriteSignup) TableName() string { return "meteorite_signups" }

func meteoriteAddrHash(addr string) string {
	sum := sha256.Sum256([]byte("meteorite-signup:" + addr))
	return hex.EncodeToString(sum[:])
}

// MeteoriteSignupAllowed is false when the address already made three sign-ups in the last day.
func MeteoriteSignupAllowed(addr string) (bool, error) {
	limit := setting.MeteoriteSignupsPerDay()
	if limit == 0 {
		return true, nil
	}
	var count int64
	err := DB.Model(&MeteoriteSignup{}).
		Where("addr_hash = ? AND created_at > ?", meteoriteAddrHash(addr), time.Now().Unix()-24*3600).
		Count(&count).Error
	return count < int64(limit), err
}

// MeteoriteRecordSignup counts one finished sign-up for the address.
func MeteoriteRecordSignup(addr string) error {
	now := time.Now().Unix()
	if err := DB.Where("created_at <= ?", now-24*3600).Delete(&MeteoriteSignup{}).Error; err != nil {
		return err
	}
	return DB.Create(&MeteoriteSignup{AddrHash: meteoriteAddrHash(addr), CreatedAt: now}).Error
}

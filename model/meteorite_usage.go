package model

import (
	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// meteorite: the rows behind a user's Usage page (R-077 v2, D-157). Only the caller's own logs are
// read, and only the columns the page shows: never the channel, group or IP of another request.

// MeteoriteUsageRow is one request of a user, successful (LogTypeConsume) or failed (LogTypeError).
type MeteoriteUsageRow struct {
	CreatedAt        int64
	Type             int
	ModelName        string
	TokenName        string
	Quota            int
	PromptTokens     int
	CompletionTokens int
	UseTime          int
	Other            string
}

// meteoriteUsageMaxRows bounds one summary, so a very busy key cannot make the page read the whole
// log table; at this size the summary of the oldest days is short of some requests.
const meteoriteUsageMaxRows = 200000

// MeteoriteUsageRowsSince calls fn with each request of the user since the given time, oldest first.
func MeteoriteUsageRowsSince(userId int, since int64, fn func(*MeteoriteUsageRow)) error {
	rows, err := LOG_DB.Model(&Log{}).
		Select("created_at, type, model_name, token_name, quota, prompt_tokens, completion_tokens, use_time, other").
		Where("user_id = ? AND type IN ? AND created_at >= ?", userId, []int{LogTypeConsume, LogTypeError}, since).
		Order("created_at").Limit(meteoriteUsageMaxRows).Rows()
	if err != nil {
		return err
	}
	defer rows.Close()
	var row MeteoriteUsageRow
	for rows.Next() {
		row = MeteoriteUsageRow{}
		if err := LOG_DB.ScanRows(rows, &row); err != nil {
			return err
		}
		fn(&row)
	}
	return rows.Err()
}

// MeteoriteRequestFilter selects the rows of the Requests view.
type MeteoriteRequestFilter struct {
	Kind      string // "all", "ok", "failed" or "topup"
	Paid      string // "", "free" or "balance"
	ModelName string
	TokenName string
	Start     int64
	End       int64
}

const meteoriteFreeMarker = `%"billing_source":"free"%`

func (f MeteoriteRequestFilter) apply(tx *gorm.DB) *gorm.DB {
	switch f.Kind {
	case "ok":
		tx = tx.Where("type = ?", LogTypeConsume)
	case "failed":
		tx = tx.Where("type = ?", LogTypeError)
	case "topup":
		tx = tx.Where("type = ?", LogTypeTopup)
	default:
		tx = tx.Where("type IN ?", []int{LogTypeConsume, LogTypeError, LogTypeTopup})
	}
	switch f.Paid {
	case "free":
		tx = tx.Where("type = ? AND other LIKE ?", LogTypeConsume, meteoriteFreeMarker)
	case "balance":
		tx = tx.Where("type = ? AND other NOT LIKE ?", LogTypeConsume, meteoriteFreeMarker)
	}
	if f.ModelName != "" {
		tx = tx.Where("model_name = ?", f.ModelName)
	}
	if f.TokenName != "" {
		tx = tx.Where("token_name = ?", f.TokenName)
	}
	if f.Start > 0 {
		tx = tx.Where("created_at >= ?", f.Start)
	}
	if f.End > 0 {
		tx = tx.Where("created_at <= ?", f.End)
	}
	return tx
}

// MeteoriteUserRequests returns one page of the user's requests and top-ups, newest first, with the
// public part of each row's details only.
func MeteoriteUserRequests(userId int, f MeteoriteRequestFilter, offset, limit int) ([]*Log, int64, error) {
	var total int64
	base := func() *gorm.DB { return f.apply(LOG_DB.Model(&Log{}).Where("user_id = ?", userId)) }
	if err := base().Limit(logSearchCountLimit).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var logs []*Log
	order := "created_at desc, id desc"
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		order = clickHouseLogOrder("")
	}
	if err := base().Order(order).Limit(limit).Offset(offset).Find(&logs).Error; err != nil {
		return nil, 0, err
	}
	for _, l := range logs {
		l.Other = formatLogOtherJSON(l.Other, logOtherVisibilityUser)
	}
	return logs, total, nil
}

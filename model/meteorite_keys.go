package model

import (
	"errors"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"gorm.io/gorm"
)

// meteorite: keys made for a user by the verification backend (R-039, STAGE2-8, STAGE2-9). A user
// has any number of regular keys and at most one free key. The full key is returned once, at
// creation or rotation; lists only ever hold a masked form.

const MeteoriteKindFree = "free"

var ErrMeteoriteKeyLimit = errors.New("the limit of keys is reached")

func MeteoriteUserTokens(userId int) ([]*Token, error) {
	var tokens []*Token
	err := DB.Where("user_id = ?", userId).Order("id").Find(&tokens).Error
	return tokens, err
}

// MeteoriteFreeToken is the user's first key, the one the rewards page manages (D-003: every key
// spends free tokens first, so there is no separate free key any more).
func MeteoriteFreeToken(userId int) (*Token, error) {
	var token Token
	err := DB.Where("user_id = ?", userId).Order("id").First(&token).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	return &token, err
}

// MeteoriteCreateKey makes an unlimited key. maxRegular is the limit on regular keys; the free
// key is never counted in it.
func MeteoriteCreateKey(userId int, name, kind string, maxRegular int) (*Token, string, error) {
	if count, err := CountUserTokens(userId); err != nil {
		return nil, "", err
	} else if int(count) >= maxRegular {
		return nil, "", ErrMeteoriteKeyLimit
	}
	key, err := common.GenerateKey()
	if err != nil {
		return nil, "", err
	}
	stored := kind
	token := &Token{
		UserId:              userId,
		Name:                name,
		Key:                 key,
		CreatedTime:         common.GetTimestamp(),
		AccessedTime:        common.GetTimestamp(),
		ExpiredTime:         -1,
		UnlimitedQuota:      true,
		AllowUserQuotaQuery: true,
		MeteoriteKind:       stored,
	}
	if err := token.Insert(); err != nil {
		return nil, "", err
	}
	return token, key, nil
}

// MeteoriteRotateKey gives a key a new secret; the old one stops at once.
func MeteoriteRotateKey(userId, id int) (string, error) {
	token, err := GetTokenByIds(id, userId)
	if err != nil {
		return "", err
	}
	if cacheErr := invalidateTokenCacheForMutation(token.Key); cacheErr != nil {
		common.SysLog(common.LogText("failed to invalidate token cache before rotation: %s", cacheErr.Error()))
	}
	key, err := common.GenerateKey()
	if err != nil {
		return "", err
	}
	token.Key = key
	if err := DB.Model(token).Select("key").Updates(token).Error; err != nil {
		return "", err
	}
	return key, nil
}

// MeteoriteSetKeyLimits sets the admin's override of the limits of one key; 0 means the tier default.
func MeteoriteSetKeyLimits(tokenId, rpm, tpm int) error {
	var token Token
	if err := DB.First(&token, "id = ?", tokenId).Error; err != nil {
		return err
	}
	if cacheErr := invalidateTokenCacheForMutation(token.Key); cacheErr != nil {
		common.SysLog(common.LogText("failed to invalidate token cache before the limits change: %s", cacheErr.Error()))
	}
	return DB.Model(&token).Select("rpm_limit", "tpm_limit").Updates(map[string]any{"rpm_limit": rpm, "tpm_limit": tpm}).Error
}

// MeteoriteKeysWithLimits are the keys that carry an override.
func MeteoriteKeysWithLimits() ([]Token, error) {
	var tokens []Token
	err := DB.Select("id", "user_id", "name", "rpm_limit", "tpm_limit", "meteorite_kind").
		Where("rpm_limit > 0 OR tpm_limit > 0").Order("id").Find(&tokens).Error
	return tokens, err
}

func MeteoriteSetContinue(userId, id int, on bool) error {
	token, err := GetTokenByIds(id, userId)
	if err != nil {
		return err
	}
	if cacheErr := invalidateTokenCacheForMutation(token.Key); cacheErr != nil {
		common.SysLog(common.LogText("failed to invalidate token cache before the switch: %s", cacheErr.Error()))
	}
	return DB.Model(token).Select("meteorite_continue").Updates(map[string]any{"meteorite_continue": on}).Error
}

// MeteoriteMaskKey shows the start and the end of a key and nothing between.
func MeteoriteMaskKey(key string) string {
	key = "sk-" + strings.TrimPrefix(key, "sk-")
	if len(key) <= 10 {
		return strings.Repeat("*", len(key))
	}
	return key[:5] + strings.Repeat("*", 8) + key[len(key)-4:]
}

// MeteoriteCleanPoolOrder keeps the ids of pools that exist, once each, in the order given.
func MeteoriteCleanPoolOrder(raw string) string {
	seen := map[int]bool{}
	var out []string
	for _, part := range strings.Split(raw, ",") {
		id, err := strconv.Atoi(strings.TrimSpace(part))
		if err != nil || seen[id] {
			continue
		}
		if _, ok := setting.RewardPoolByID(id); !ok {
			continue
		}
		seen[id] = true
		out = append(out, strconv.Itoa(id))
	}
	return strings.Join(out, ",")
}

// MeteoriteAckMigration clears the marker of a key that was a free key, once its owner has seen
// the banner (D-038).
func MeteoriteAckMigration(userId, id int) error {
	token, err := GetTokenByIds(id, userId)
	if err != nil {
		return err
	}
	if cacheErr := invalidateTokenCacheForMutation(token.Key); cacheErr != nil {
		common.SysLog(common.LogText("failed to invalidate token cache before the banner: %s", cacheErr.Error()))
	}
	return DB.Model(token).Select("meteorite_kind").Updates(map[string]any{"meteorite_kind": ""}).Error
}

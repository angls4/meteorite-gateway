package controller

import (
	"github.com/QuantumNous/new-api/model"
)

// meteorite: the view of a key for the rewards endpoints (R-039).

type meteoriteKeyView struct {
	Id          int    `json:"id"`
	Name        string `json:"name"`
	Kind        string `json:"kind"`
	Status      int    `json:"status"`
	CreatedTime int64  `json:"created_time"`
	Masked      string `json:"masked"`
	Continue    bool   `json:"continue"`
	RpmLimit    int    `json:"rpm_limit"`
	TpmLimit    int    `json:"tpm_limit"`
	// Legacy marks a key that was a free key before D-003; its owner sees one banner.
	Legacy    bool   `json:"legacy"`
	PoolOrder string `json:"pool_order"`
}

func meteoriteKeyOf(t *model.Token) meteoriteKeyView {
	kind := "regular"
	legacy := t.MeteoriteKind == model.MeteoriteKindFree
	return meteoriteKeyView{t.Id, t.Name, kind, t.Status, t.CreatedTime, model.MeteoriteMaskKey(t.Key), t.MeteoriteContinue, t.RpmLimit, t.TpmLimit, legacy, t.MeteoritePoolOrder}
}

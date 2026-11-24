package dto

type PlayGroundRequest struct {
	Model string `json:"model,omitempty"`
	Group string `json:"group,omitempty"`
	// meteorite: the API key the request is made and billed with (D-088)
	TokenId int `json:"token_id,omitempty"`
}

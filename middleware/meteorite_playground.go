package middleware

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/gin-gonic/gin"
)

// meteorite: the playground sends a request with one of the user's own API keys and nothing else,
// so it is billed, limited and routed exactly like a call with that key: the free key draws on
// the allowance and the pools, a regular key on the balance (D-088).
func PlaygroundTokenAuth() gin.HandlerFunc {
	return func(c *gin.Context) {
		req := &dto.PlayGroundRequest{}
		if err := common.UnmarshalBodyReusable(c, req); err != nil {
			abortWithOpenAiMessage(c, http.StatusBadRequest, "Invalid playground request")
			return
		}
		if req.TokenId <= 0 {
			abortWithOpenAiMessage(c, http.StatusBadRequest, "Choose an API key to use in the playground")
			return
		}
		token, err := model.GetTokenByIds(req.TokenId, c.GetInt("id"))
		if err != nil || token == nil {
			abortWithOpenAiMessage(c, http.StatusBadRequest, "The API key does not exist")
			return
		}
		if token.Status != common.TokenStatusEnabled {
			abortWithOpenAiMessage(c, http.StatusForbidden, "The API key is not enabled")
			return
		}
		if token.ExpiredTime != -1 && token.ExpiredTime < common.GetTimestamp() {
			abortWithOpenAiMessage(c, http.StatusForbidden, "The API key has expired")
			return
		}
		if err := SetupContextForToken(c, token); err != nil {
			abortWithOpenAiMessage(c, http.StatusInternalServerError, "The API key could not be used")
			return
		}
		if token.Group != "" {
			common.SetContextKey(c, constant.ContextKeyUsingGroup, token.Group)
		}
		c.Next()
	}
}

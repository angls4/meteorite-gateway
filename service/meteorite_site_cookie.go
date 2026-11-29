package service

import (
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
)

// meteorite: D-149. A marker that a dashboard session exists, readable by the public site
// (meteorite.run) so its header can offer "Open dashboard" instead of "Start free" and "Sign in".
// Like the session hint it holds the constant "1": no user id, no token, nothing that grants access.
// It is written and cleared with the Refresh Cookie, so it never outlives the session.
//
// METEORITE_SITE_COOKIE_DOMAIN sets its domain (".meteorite.run" in production) so the site's host
// receives it. Unset, the cookie is host-only, which locally still reaches the site because browsers
// share localhost cookies across ports. SameSite is Lax so a visitor arriving on the site from a
// link elsewhere still sends it.
const MeteoriteSiteCookieName = "mt_signed_in"

func meteoriteSiteCookie(value string, maxAge int, expires time.Time) *http.Cookie {
	return &http.Cookie{
		Name:     MeteoriteSiteCookieName,
		Value:    value,
		Path:     "/",
		Domain:   strings.TrimSpace(common.GetEnvOrDefaultString("METEORITE_SITE_COOKIE_DOMAIN", "")),
		MaxAge:   maxAge,
		Expires:  expires,
		HttpOnly: false,
		Secure:   common.SessionCookieSecure,
		SameSite: http.SameSiteLaxMode,
	}
}

func writeMeteoriteSiteCookie(c *gin.Context, maxAge int, expiresAt time.Time) {
	http.SetCookie(c.Writer, meteoriteSiteCookie(SessionHintCookieValue, maxAge, expiresAt))
}

func clearMeteoriteSiteCookie(c *gin.Context) {
	http.SetCookie(c.Writer, meteoriteSiteCookie("", -1, time.Unix(1, 0)))
}

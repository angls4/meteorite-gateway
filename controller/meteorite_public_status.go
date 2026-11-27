package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"

	"github.com/gin-gonic/gin"
)

// meteorite: the per-model figures behind meteorite.run/status (R-080): the state now and the speed
// over the last hour from new-api's performance metrics, and router switches over 24 hours from
// the usage log. Counts and averages only: never a router, channel, group or ratio (D-048).

// A model is Degraded below this success rate (percent, as perf_metrics reports it) in the last
// hour, and Down when nothing succeeded.
const meteoriteDegradedBelow = 90.0

type meteoriteModelStatus struct {
	Model        string   `json:"model"`
	State        string   `json:"state"` // up, degraded, down, or none when there was no request
	AvgLatencyMs *int64   `json:"avg_latency_ms"`
	AvgTtftMs    *int64   `json:"avg_ttft_ms"`
	AvgTps       *float64 `json:"avg_tps"`
	Switches24h  int      `json:"router_switches_24h"`
}

func MeteoritePublicStatus(c *gin.Context) {
	now := time.Now()
	switches, err := meteoriteRouterSwitches(now.Add(-24 * time.Hour).Unix())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	out := []meteoriteModelStatus{}
	for _, p := range model.GetPricing() {
		if p.QuotaType != 0 {
			continue
		}
		row := meteoriteModelStatus{Model: p.ModelName, State: "none", Switches24h: switches[p.ModelName]}
		result, err := perfmetrics.Query(perfmetrics.QueryParams{Model: p.ModelName, Hours: 1})
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if s := result.Summary; s != nil {
			latency, tps := s.AvgLatencyMs, s.AvgTps
			row.AvgLatencyMs, row.AvgTps = &latency, &tps
			switch {
			case s.SuccessRate <= 0:
				row.State = "down"
			case s.SuccessRate < meteoriteDegradedBelow:
				row.State = "degraded"
			default:
				row.State = "up"
			}
			// Time to first token: the mean over the groups that measured it; the groups stay here.
			var sum, n int64
			for _, g := range result.Groups {
				if g.AvgTtftMs > 0 {
					sum += g.AvgTtftMs
					n++
				}
			}
			if n > 0 {
				ttft := sum / n
				row.AvgTtftMs = &ttft
			}
		}
		out = append(out, row)
	}
	c.Header("Cache-Control", "public, max-age=60")
	c.JSON(http.StatusOK, gin.H{"updated_at": now.UTC().Format(time.RFC3339), "models": out})
}

// meteoriteRouterSwitches counts, per model, the requests since `since` that were tried on more
// than one router before they were answered or failed (the use_channel list in the log).
func meteoriteRouterSwitches(since int64) (map[string]int, error) {
	var rows []struct {
		ModelName string
		Other     string
	}
	err := model.LOG_DB.Model(&model.Log{}).Select("model_name, other").
		Where("created_at >= ? AND type IN ? AND other LIKE ?", since,
			[]int{model.LogTypeConsume, model.LogTypeError}, "%use_channel%").
		Find(&rows).Error
	if err != nil {
		return nil, err
	}
	out := map[string]int{}
	for _, r := range rows {
		var other struct {
			AdminInfo struct {
				UseChannel []string `json:"use_channel"`
			} `json:"admin_info"`
		}
		if common.UnmarshalJsonStr(r.Other, &other) != nil {
			continue
		}
		if len(other.AdminInfo.UseChannel) > 1 {
			out[r.ModelName]++
		}
	}
	return out, nil
}

package controller

import (
	"math"
	"sort"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

// meteorite: the Usage page of a signed-in user (R-077 v2, D-157). The figures are added up here
// from the user's own logs, so the page needs one request per range and filter. Free-token
// requests keep their price in the log's quota while the balance is not charged: "value" is that
// price for every request, "cost" is what the balance paid. No channel, group or ratio leaves here.

const meteoriteHeatmapWeeks = 12

type meteoriteUsageGroup struct {
	Name         string  `json:"name"`
	Requests     int     `json:"requests"`
	Errors       int     `json:"errors"`
	InputTokens  int64   `json:"input_tokens"`
	OutputTokens int64   `json:"output_tokens"`
	CacheTokens  int64   `json:"cache_tokens"`
	ValueUSD     float64 `json:"value_usd"`
	CostUSD      float64 `json:"cost_usd"`
}

func (g *meteoriteUsageGroup) add(r *meteoriteUsageRequest) {
	g.Requests++
	if r.failed {
		g.Errors++
		return
	}
	g.InputTokens += int64(r.input)
	g.OutputTokens += int64(r.output)
	g.CacheTokens += int64(r.cache)
	g.ValueUSD += r.value
	g.CostUSD += r.cost
}

type meteoriteUsageBucket struct {
	Start      int64              `json:"start"`
	Requests   int                `json:"requests"`
	Tokens     int64              `json:"tokens"`
	ValueUSD   float64            `json:"value_usd"`
	FreeUSD    float64            `json:"free_usd"`
	BalanceUSD float64            `json:"balance_usd"`
	Models     map[string]float64 `json:"models"`
	ModelTok   map[string]int64   `json:"model_tokens"`
	ModelReq   map[string]int     `json:"model_requests"`
}

type meteoriteUsageRequest struct {
	failed               bool
	free                 bool
	input, output, cache int
	value, cost          float64
	official             float64
	hasOfficial          bool
	useTime              int
}

func meteoriteReadUsageRow(row *model.MeteoriteUsageRow) meteoriteUsageRequest {
	r := meteoriteUsageRequest{failed: row.Type == model.LogTypeError, input: row.PromptTokens,
		output: row.CompletionTokens, useTime: row.UseTime}
	if r.failed {
		return r
	}
	var other map[string]any
	if row.Other != "" {
		_ = common.UnmarshalJsonStr(row.Other, &other)
	}
	r.free = other["billing_source"] == "free"
	if v, ok := other["cache_tokens"].(float64); ok {
		r.cache = int(v)
	}
	if v, ok := other["meteorite_official_usd"].(float64); ok {
		r.official, r.hasOfficial = v, true
	}
	r.value = float64(row.Quota) / common.QuotaPerUnit
	if !r.free {
		r.cost = r.value
	}
	return r
}

func meteoriteUserLocation(userId int) *time.Location {
	zone := meteoriteDefaultTimeZone
	if user, err := model.GetUserById(userId, true); err == nil {
		if z := user.GetSetting().MeteoriteTimeZone; z != "" {
			zone = z
		}
	}
	loc, err := time.LoadLocation(zone)
	if err != nil {
		return time.UTC
	}
	return loc
}

func meteoriteStartOfDay(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, t.Location())
}

func meteoritePercentile(sorted []int, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	i := int(math.Ceil(p*float64(len(sorted)))) - 1
	return float64(sorted[max(i, 0)])
}

func meteoriteSortedGroups(m map[string]*meteoriteUsageGroup) []*meteoriteUsageGroup {
	out := make([]*meteoriteUsageGroup, 0, len(m))
	for _, g := range m {
		out = append(out, g)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].ValueUSD != out[j].ValueUSD {
			return out[i].ValueUSD > out[j].ValueUSD
		}
		return out[i].Requests > out[j].Requests
	})
	return out
}

// MeteoriteMeUsageSummary returns the Overview and Breakdown figures for one range (24h, 7d or
// 30d) and filter (model, key, paid = free or balance), plus a 12-week activity heatmap.
func MeteoriteMeUsageSummary(c *gin.Context) {
	userId := c.GetInt("id")
	loc := meteoriteUserLocation(userId)
	now := time.Now().In(loc)
	rangeID := c.DefaultQuery("range", "7d")
	modelName, keyName, paid := c.Query("model"), c.Query("key"), c.Query("paid")

	hourly := rangeID == "24h"
	var start time.Time
	switch rangeID {
	case "24h":
		start = now.Truncate(time.Hour).Add(-23 * time.Hour)
	case "30d":
		start = meteoriteStartOfDay(now).AddDate(0, 0, -29)
	default:
		rangeID = "7d"
		start = meteoriteStartOfDay(now).AddDate(0, 0, -6)
	}
	today := meteoriteStartOfDay(now)
	weekday := (int(today.Weekday()) + 6) % 7 // Monday is 0
	heatStart := today.AddDate(0, 0, -weekday-7*(meteoriteHeatmapWeeks-1))

	var buckets []*meteoriteUsageBucket
	bucketOf := map[int64]*meteoriteUsageBucket{}
	for t := start; !t.After(now); {
		b := &meteoriteUsageBucket{Start: t.Unix(), Models: map[string]float64{},
			ModelTok: map[string]int64{}, ModelReq: map[string]int{}}
		buckets = append(buckets, b)
		bucketOf[t.Unix()] = b
		if hourly {
			t = t.Add(time.Hour)
		} else {
			t = t.AddDate(0, 0, 1)
		}
	}
	bucketKey := func(ts int64) int64 {
		t := time.Unix(ts, 0).In(loc)
		if hourly {
			return t.Truncate(time.Hour).Unix()
		}
		return meteoriteStartOfDay(t).Unix()
	}

	heat := map[string]float64{}
	models := map[string]*meteoriteUsageGroup{}
	keys := map[string]*meteoriteUsageGroup{}
	total := meteoriteUsageGroup{}
	var officialUSD, savedUSD, freeUSD float64
	var latencies []int
	since := min(start.Unix(), heatStart.Unix())

	err := model.MeteoriteUsageRowsSince(userId, since, func(row *model.MeteoriteUsageRow) {
		r := meteoriteReadUsageRow(row)
		if !r.failed {
			heat[time.Unix(row.CreatedAt, 0).In(loc).Format(time.DateOnly)] += r.value
		}
		if row.CreatedAt < start.Unix() ||
			(modelName != "" && row.ModelName != modelName) ||
			(keyName != "" && row.TokenName != keyName) ||
			(paid != "" && (r.failed || r.free != (paid == "free"))) {
			return
		}
		total.add(&r)
		for _, g := range []struct {
			m    map[string]*meteoriteUsageGroup
			name string
		}{{models, row.ModelName}, {keys, row.TokenName}} {
			if g.m[g.name] == nil {
				g.m[g.name] = &meteoriteUsageGroup{Name: g.name}
			}
			g.m[g.name].add(&r)
		}
		b := bucketOf[bucketKey(row.CreatedAt)]
		if b != nil {
			b.Requests++
			b.ModelReq[row.ModelName]++
		}
		if r.failed {
			return
		}
		latencies = append(latencies, r.useTime)
		if r.free {
			freeUSD += r.value
		}
		if r.hasOfficial {
			officialUSD += r.official
			savedUSD += math.Max(r.official-r.cost, 0)
		}
		if b != nil {
			tokens := int64(r.input + r.output)
			b.Tokens += tokens
			b.ValueUSD += r.value
			b.Models[row.ModelName] += r.value
			b.ModelTok[row.ModelName] += tokens
			if r.free {
				b.FreeUSD += r.value
			} else {
				b.BalanceUSD += r.value
			}
		}
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	sort.Ints(latencies)

	type heatDay struct {
		Day      string  `json:"day"`
		ValueUSD float64 `json:"value_usd"`
	}
	days := []heatDay{}
	longest, run := 0, 0
	var heatTotal float64
	for d := heatStart; !d.After(today); d = d.AddDate(0, 0, 1) {
		v := heat[d.Format(time.DateOnly)]
		days = append(days, heatDay{Day: d.Format(time.DateOnly), ValueUSD: v})
		heatTotal += v
		if v > 0 {
			run++
			longest = max(longest, run)
		} else {
			run = 0
		}
	}
	cacheRate := 0.0
	if total.InputTokens > 0 {
		cacheRate = math.Min(float64(total.CacheTokens)/float64(total.InputTokens), 1)
	}
	errorRate := 0.0
	if total.Requests > 0 {
		errorRate = float64(total.Errors) / float64(total.Requests)
	}

	common.ApiSuccess(c, gin.H{
		"range":    rangeID,
		"bucket":   map[bool]string{true: "hour", false: "day"}[hourly],
		"start":    start.Unix(),
		"end":      now.Unix(),
		"timezone": loc.String(),
		"totals": gin.H{
			"requests": total.Requests, "errors": total.Errors, "error_rate": errorRate,
			"input_tokens": total.InputTokens, "output_tokens": total.OutputTokens,
			"cache_tokens": total.CacheTokens, "cache_hit_rate": cacheRate,
			"value_usd": total.ValueUSD, "cost_usd": total.CostUSD, "free_usd": freeUSD,
			"official_usd": officialUSD, "saved_usd": savedUSD,
			"latency_p50": meteoritePercentile(latencies, 0.5),
			"latency_p95": meteoritePercentile(latencies, 0.95),
		},
		"buckets": buckets,
		"models":  meteoriteSortedGroups(models),
		"keys":    meteoriteSortedGroups(keys),
		"heatmap": gin.H{
			"days":           days,
			"longest_streak": longest,
			"avg_day_usd":    heatTotal / float64(len(days)),
			"avg_week_usd":   heatTotal / meteoriteHeatmapWeeks,
		},
	})
}

// MeteoriteMeRequests returns one page of the user's requests, failed requests and top-ups (the
// Requests view), newest first, with the public details of each.
func MeteoriteMeRequests(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("p", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("size", "50"))
	page = max(page, 1)
	size = min(max(size, 1), 100)
	start, _ := strconv.ParseInt(c.Query("start"), 10, 64)
	end, _ := strconv.ParseInt(c.Query("end"), 10, 64)
	f := model.MeteoriteRequestFilter{Kind: c.DefaultQuery("kind", "all"), Paid: c.Query("paid"),
		ModelName: c.Query("model"), TokenName: c.Query("key"), Start: start, End: end}
	logs, total, err := model.MeteoriteUserRequests(c.GetInt("id"), f, (page-1)*size, size)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	items := make([]gin.H, 0, len(logs))
	for _, l := range logs {
		row := &model.MeteoriteUsageRow{CreatedAt: l.CreatedAt, Type: l.Type, Quota: l.Quota,
			PromptTokens: l.PromptTokens, CompletionTokens: l.CompletionTokens, UseTime: l.UseTime, Other: l.Other}
		r := meteoriteReadUsageRow(row)
		item := gin.H{"id": l.Id, "created_at": l.CreatedAt, "kind": "ok", "model": l.ModelName,
			"key": l.TokenName, "input_tokens": l.PromptTokens, "output_tokens": l.CompletionTokens,
			"cache_tokens": r.cache, "use_time": l.UseTime, "stream": l.IsStream,
			"request_id": l.RequestId, "ip": l.Ip}
		var other map[string]any
		if l.Other != "" {
			_ = common.UnmarshalJsonStr(l.Other, &other)
		}
		if v, ok := other["frt"].(float64); ok && v > 0 {
			item["first_token_ms"] = v
		}
		switch l.Type {
		case model.LogTypeError:
			// The log's message can name an upstream, so only the status and the error code leave
			// here (D-048).
			item["kind"] = "failed"
			if v, ok := other["status_code"].(float64); ok {
				item["status"] = int(v)
			}
			if v, ok := other["error_code"].(string); ok {
				item["error_code"] = v
			}
		case model.LogTypeTopup:
			item["kind"] = "topup"
			item["value_usd"] = float64(l.Quota) / common.QuotaPerUnit
		default:
			item["paid_from"] = map[bool]string{true: "free", false: "balance"}[r.free]
			item["value_usd"] = r.value
			item["cost_usd"] = r.cost
			if r.hasOfficial {
				item["official_usd"] = r.official
				item["saved_usd"] = math.Max(r.official-r.cost, 0)
			}
		}
		items = append(items, item)
	}
	common.ApiSuccess(c, gin.H{"items": items, "total": total, "page": page, "size": size})
}

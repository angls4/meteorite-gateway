package billingexpr

import "testing"

func TestSettlementAppliesTheMeteoriteFactor(t *testing.T) {
	snap := &BillingSnapshot{
		BillingMode: "tiered_expr", ExprString: "p * 3", GroupRatio: 1, QuotaPerUnit: 500000, ExprVersion: 1,
	}
	snap.ExprHash = ExprHashString(snap.ExprString)
	full, err := ComputeTieredQuota(snap, TokenParams{P: 1_000_000})
	if err != nil {
		t.Fatal(err)
	}
	half := 0.5
	snap.MeteoriteFactor = &half
	got, err := ComputeTieredQuota(snap, TokenParams{P: 1_000_000})
	if err != nil {
		t.Fatal(err)
	}
	if full.ActualQuotaAfterGroup == 0 || got.ActualQuotaAfterGroup*2 != full.ActualQuotaAfterGroup {
		t.Errorf("half price: %d vs %d", got.ActualQuotaAfterGroup, full.ActualQuotaAfterGroup)
	}
}

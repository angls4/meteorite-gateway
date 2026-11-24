package service

import "os"

// meteorite: keys of API tokens and channels are stored sealed (R-005), which needs a key. The
// value is for tests only.
func init() {
	if os.Getenv("METEORITE_SEAL_KEY") == "" {
		_ = os.Setenv("METEORITE_SEAL_KEY", "test-only-seal-key-0123456789abcdef")
	}
}

package main

import "testing"

func TestAdd(t *testing.T) {
	t.Parallel()

	if got := Add(40, 2); got != 42 {
		t.Errorf("Add(40, 2) = %d, want 42", got)
	}
}

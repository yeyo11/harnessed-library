// Package hello is the starter's one function. main only prints what it returns, so the logic can
// be tested without running the program.
package hello

import "fmt"

// Greeting returns the line the program prints for name.
func Greeting(name string) string {
	return fmt.Sprintf("Hello, %s!", name)
}

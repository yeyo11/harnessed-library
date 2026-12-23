package main

import (
	"fmt"

	"{{h:module}}/internal/hello"
)

func main() {
	fmt.Println(hello.Greeting("world"))
}

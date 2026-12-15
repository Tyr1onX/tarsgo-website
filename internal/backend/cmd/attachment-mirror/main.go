package main

import (
	"log"
	"net"
	"net/http"
	"os"
	"time"

	"tarsgo-backend/service/attachmentmirror"
)

func main() {
	root := os.Getenv("ATTACHMENT_MIRROR_ROOT")
	if root == "" {
		log.Fatal("ATTACHMENT_MIRROR_ROOT is required")
	}
	cache, err := attachmentmirror.NewServer(root, os.Getenv("ATTACHMENT_MIRROR_ORIGIN"), os.Getenv("ATTACHMENT_MIRROR_KEY"), 8<<30, 12<<30)
	if err != nil {
		log.Fatal("initialize private attachment mirror: ", err)
	}
	go func() {
		for range time.NewTicker(5*time.Minute).C {
			if err := cache.Trim(); err != nil {
				log.Print("attachment cache trim failed")
			}
		}
	}()
	listener, err := net.Listen("tcp", "127.0.0.1:18771")
	if err != nil {
		log.Fatal(err)
	}
	server := &http.Server{Handler: cache, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Minute, WriteTimeout: 20 * time.Minute, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16 << 10}
	log.Fatal(server.Serve(listener))
}

package email

import (
	"bytes"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
)

const MaxInlineImageBytes = 2 << 20

// ValidateInlineImage verifies a complete, bounded PNG or JPEG before it is
// stored or attached to an email.
func ValidateInlineImage(data []byte, label string) (contentType string, extension string, err error) {
	if len(data) == 0 || len(data) > MaxInlineImageBytes {
		return "", "", fmt.Errorf("%s内容为空或超过 2MB", label)
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > 4096 || cfg.Height > 4096 || int64(cfg.Width)*int64(cfg.Height) > 16_000_000 {
		return "", "", fmt.Errorf("%s图片尺寸不合法或过大", label)
	}
	_, decoded, err := image.Decode(bytes.NewReader(data))
	if err != nil || decoded != format {
		return "", "", fmt.Errorf("%s不是完整有效的 PNG 或 JPEG 图片", label)
	}
	switch format {
	case "png":
		return "image/png", "png", nil
	case "jpeg":
		return "image/jpeg", "jpg", nil
	default:
		return "", "", fmt.Errorf("%s仅支持 PNG 或 JPEG 图片", label)
	}
}

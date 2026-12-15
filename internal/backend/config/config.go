package config

import (
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	App              AppConfig
	Database         DatabaseConfig
	CORS             CORSConfig
	Auth             AuthConfig
	Email            EmailConfig
	Feishu           FeishuConfig
	Douyin           DouyinConfig
	Source           SourceConfig
	AttachmentMirror AttachmentMirrorConfig
}

type AppConfig struct {
	Env         string
	Host        string
	Port        string
	GinMode     string
	AutoMigrate bool
}

type DatabaseConfig struct {
	Host            string
	Port            string
	Name            string
	User            string
	Password        string
	Charset         string
	Loc             string
	ParseTime       bool
	MaxIdleConns    int
	MaxOpenConns    int
	ConnMaxLifetime time.Duration
	ConnectTimeout  time.Duration
}

type CORSConfig struct {
	AllowedOrigins []string
}

type AuthConfig struct {
	JWTSecret           string
	CookieName          string
	TokenTTL            time.Duration
	CookieMaxAgeSeconds int
	CookieSecure        bool
	CookieSameSite      http.SameSite
}

type EmailConfig struct {
	APIKey string `json:"-"`
	APIURL string `json:"-"`
	From   string
}

type FeishuConfig struct {
	AppID             string
	AppSecret         string
	EncryptKey        string
	VerificationToken string
	BitableAppToken   string
	BitableTableID    string
}

type DouyinConfig struct {
	ClientKey    string
	ClientSecret string
}

type AttachmentMirrorConfig struct {
	URL string
	Key string `json:"-"`
}

type SourceConfig struct {
	EnvFilePath string
}

func Load() (*Config, error) {
	envFilePath, err := ResolveEnvFilePath()
	if err != nil {
		return nil, err
	}

	if err := loadEnvFile(envFilePath); err != nil {
		return nil, err
	}

	cfg := &Config{
		App: AppConfig{
			Env:         getEnv("APP_ENV", "development"),
			Host:        strings.TrimSpace(os.Getenv("APP_HOST")),
			Port:        getEnv("APP_PORT", "8080"),
			GinMode:     getEnv("GIN_MODE", "debug"),
			AutoMigrate: getEnvAsBool("APP_AUTO_MIGRATE", true),
		},
		Database: DatabaseConfig{
			Host:            os.Getenv("DB_HOST"),
			Port:            getEnv("DB_PORT", "3306"),
			Name:            os.Getenv("DB_NAME"),
			User:            os.Getenv("DB_USER"),
			Password:        os.Getenv("DB_PASSWORD"),
			Charset:         getEnv("DB_CHARSET", "utf8mb4"),
			Loc:             getEnv("DB_LOC", "Local"),
			ParseTime:       getEnvAsBool("DB_PARSE_TIME", true),
			MaxIdleConns:    getEnvAsInt("DB_MAX_IDLE_CONNS", 10),
			MaxOpenConns:    getEnvAsInt("DB_MAX_OPEN_CONNS", 20),
			ConnMaxLifetime: time.Duration(getEnvAsInt("DB_CONN_MAX_LIFETIME_MINUTES", 30)) * time.Minute,
			ConnectTimeout:  5 * time.Second,
		},
		CORS: CORSConfig{
			AllowedOrigins: splitAndClean(getEnv(
				"CORS_ALLOWED_ORIGINS",
				"http://localhost:5173,http://localhost:5180",
			)),
		},
		Auth: AuthConfig{
			JWTSecret:           os.Getenv("JWT_SECRET"),
			CookieName:          getEnv("JWT_COOKIE_NAME", "tarsgo_token"),
			TokenTTL:            time.Duration(getEnvAsInt("JWT_EXPIRES_HOURS", 72)) * time.Hour,
			CookieMaxAgeSeconds: getEnvAsInt("JWT_COOKIE_MAX_AGE_SECONDS", 72*60*60),
			CookieSecure:        getEnvAsBool("JWT_COOKIE_SECURE", false),
			CookieSameSite:      parseSameSite(getEnv("JWT_COOKIE_SAME_SITE", "lax")),
		},
		Email: EmailConfig{
			APIKey: strings.TrimSpace(getEnv("EMAIL_API_KEY", os.Getenv("RESEND_API_KEY"))),
			APIURL: getEnv("EMAIL_API_URL", "https://api.resend.com/emails"),
			From:   getEnv("EMAIL_FROM", "吉甲大师 <noreply@jijiamaster.com>"),
		},
		Feishu: FeishuConfig{
			AppID:             strings.TrimSpace(os.Getenv("FEISHU_APP_ID")),
			AppSecret:         strings.TrimSpace(os.Getenv("FEISHU_APP_SECRET")),
			EncryptKey:        strings.TrimSpace(os.Getenv("FEISHU_ENCRYPT_KEY")),
			VerificationToken: strings.TrimSpace(os.Getenv("FEISHU_VERIFICATION_TOKEN")),
			BitableAppToken:   strings.TrimSpace(os.Getenv("FEISHU_BITABLE_APP_TOKEN")),
			BitableTableID:    strings.TrimSpace(os.Getenv("FEISHU_BITABLE_TABLE_ID")),
		},
		Douyin:           DouyinConfig{ClientKey: strings.TrimSpace(os.Getenv("DOUYIN_CLIENT_KEY")), ClientSecret: strings.TrimSpace(os.Getenv("DOUYIN_CLIENT_SECRET"))},
		AttachmentMirror: AttachmentMirrorConfig{URL: strings.TrimSpace(os.Getenv("ATTACHMENT_MIRROR_URL")), Key: strings.TrimSpace(os.Getenv("ATTACHMENT_MIRROR_KEY"))},
		Source: SourceConfig{
			EnvFilePath: envFilePath,
		},
	}

	missing := make([]string, 0, 13)
	if strings.TrimSpace(cfg.Database.Host) == "" {
		missing = append(missing, "DB_HOST")
	}
	if strings.TrimSpace(cfg.Database.Name) == "" {
		missing = append(missing, "DB_NAME")
	}
	if strings.TrimSpace(cfg.Database.User) == "" {
		missing = append(missing, "DB_USER")
	}
	if strings.TrimSpace(cfg.Database.Password) == "" {
		missing = append(missing, "DB_PASSWORD")
	}
	if strings.TrimSpace(cfg.Auth.JWTSecret) == "" {
		missing = append(missing, "JWT_SECRET")
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("missing required environment variables: %s", strings.Join(missing, ", "))
	}
	if strings.EqualFold(strings.TrimSpace(cfg.App.Env), "production") {
		if len(strings.TrimSpace(cfg.Auth.JWTSecret)) < 32 || strings.Contains(strings.ToLower(cfg.Auth.JWTSecret), "change") {
			return nil, fmt.Errorf("JWT_SECRET must be a unique random value of at least 32 characters in production")
		}
		if !cfg.Auth.CookieSecure {
			return nil, fmt.Errorf("JWT_COOKIE_SECURE must be true in production")
		}
		if cfg.Email.APIURL != "https://api.resend.com/emails" {
			return nil, fmt.Errorf("EMAIL_API_URL cannot be overridden in production")
		}
	}
	if strings.EqualFold(strings.TrimSpace(cfg.App.Env), "acceptance") {
		if cfg.App.Host != "127.0.0.1" || cfg.App.Port != "8182" {
			return nil, fmt.Errorf("acceptance app must bind to 127.0.0.1:8182")
		}
		if cfg.Database.Host != "127.0.0.1" || cfg.Database.Port != "3317" || cfg.Database.Name != "tarsgo_acceptance" {
			return nil, fmt.Errorf("acceptance app must use the isolated local tarsgo_acceptance database")
		}
		if cfg.Email.APIURL != "http://127.0.0.1:8126/emails" {
			return nil, fmt.Errorf("acceptance app must use the local simulated email inbox")
		}
		if os.Getenv("TARSGO_ACCEPTANCE_SEED") != "true" {
			return nil, fmt.Errorf("acceptance environment requires TARSGO_ACCEPTANCE_SEED=true")
		}
		for _, key := range []string{"TARSGO_TEST_USER_PASSWORD", "TARSGO_TEST_ADMIN_PASSWORD", "TARSGO_TEST_SUPER_ADMIN_PASSWORD"} {
			if strings.TrimSpace(os.Getenv(key)) == "" {
				return nil, fmt.Errorf("acceptance environment requires %s from the local credential store", key)
			}
		}
	}

	return cfg, nil
}

func (c AppConfig) Address() string {
	if c.Host != "" {
		return c.Host + ":" + c.Port
	}
	return ":" + c.Port
}

func (c DatabaseConfig) DSN() string {
	timeout := c.ConnectTimeout
	if timeout <= 0 {
		timeout = 5 * time.Second
	}
	return fmt.Sprintf(
		"%s:%s@tcp(%s:%s)/%s?charset=%s&parseTime=%t&loc=%s&timeout=%s",
		c.User,
		c.Password,
		c.Host,
		c.Port,
		c.Name,
		c.Charset,
		c.ParseTime,
		c.Loc,
		timeout,
	)
}

func getEnv(key string, fallback string) string {
	if value, ok := os.LookupEnv(key); ok && strings.TrimSpace(value) != "" {
		return value
	}
	return fallback
}

func getEnvAsInt(key string, fallback int) int {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}

	parsed, err := strconv.Atoi(value)
	if err != nil {
		return fallback
	}
	return parsed
}

func getEnvAsBool(key string, fallback bool) bool {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}

	parsed, err := strconv.ParseBool(value)
	if err != nil {
		return fallback
	}
	return parsed
}

func splitAndClean(value string) []string {
	items := strings.Split(value, ",")
	cleaned := make([]string, 0, len(items))

	for _, item := range items {
		trimmed := strings.TrimSpace(item)
		if trimmed != "" {
			cleaned = append(cleaned, trimmed)
		}
	}

	if len(cleaned) == 0 {
		return []string{
			"http://localhost:5173",
			"http://localhost:5180",
		}
	}

	return cleaned
}

func parseSameSite(value string) http.SameSite {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "strict":
		return http.SameSiteStrictMode
	case "none":
		return http.SameSiteNoneMode
	default:
		return http.SameSiteLaxMode
	}
}

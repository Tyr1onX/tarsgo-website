package systemconfig

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"net/http"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"

	"tarsgo-backend/service/email"
)

type customMailStub struct {
	messages []email.Message
	keys     []string
	err      error
}

func (m *customMailStub) SendEmailWithReceipt(_ context.Context, message email.Message, key string) (string, error) {
	m.messages = append(m.messages, message)
	m.keys = append(m.keys, key)
	if m.err != nil {
		return "", m.err
	}
	return "provider-receipt", nil
}

func newCustomEmailTestService(t *testing.T) (*CustomEmailService, sqlmock.Sqlmock, *customMailStub) {
	t.Helper()
	sqlDB, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { sqlDB.Close() })
	db, err := gorm.Open(mysql.New(mysql.Config{Conn: sqlDB, SkipInitializeWithVersion: true}), &gorm.Config{DisableAutomaticPing: true})
	if err != nil {
		t.Fatal(err)
	}
	mailer := &customMailStub{}
	return &CustomEmailService{db: db, mailer: mailer}, mock, mailer
}

func TestCustomRecipientsStudentRequiresExplicitDuplicateResolution(t *testing.T) {
	svc, mock, _ := newCustomEmailTestService(t)
	mock.ExpectQuery("SELECT .* FROM users AS u WHERE .*u.student_id IN").
		WillReturnRows(sqlmock.NewRows([]string{"id", "real_name", "email", "student_id"}).
			AddRow(1, "甲", "a@example.com", "001").
			AddRow(2, "乙", "b@example.com", "002").
			AddRow(3, "乙", "c@example.com", "002"))
	result, err := svc.Resolve(context.Background(), CustomRecipientInput{Mode: "student", Values: []string{"001", "001", "002", "003"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Recipients) != 1 || result.Recipients[0].Email != "a@example.com" || len(result.Issues) != 2 || len(result.Issues[0].Candidates) != 2 || result.Issues[1].Value != "003" {
		t.Fatalf("unexpected preview: %#v", result)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestCustomRecipientsEmailSupportsExternalAndDeduplicates(t *testing.T) {
	svc, mock, _ := newCustomEmailTestService(t)
	mock.ExpectQuery("SELECT .* FROM users AS u WHERE .*u.email IN").
		WillReturnRows(sqlmock.NewRows([]string{"id", "real_name", "email", "student_id"}).AddRow(1, "甲", "a@example.com", "001"))
	result, err := svc.Resolve(context.Background(), CustomRecipientInput{Mode: "email", Values: []string{"a@example.com", "A@example.com", "outside@example.com", "invalid"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Recipients) != 2 || result.Recipients[0].UserID != 1 || result.Recipients[1].UserID != 0 || len(result.Issues) != 1 {
		t.Fatalf("unexpected preview: %#v", result)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestCustomRecipientsGroupUsesEnabledMembers(t *testing.T) {
	svc, mock, _ := newCustomEmailTestService(t)
	mock.ExpectQuery("SELECT .* FROM users AS u JOIN user_group_members .*JOIN user_groups .*gm.group_id IN").
		WillReturnRows(sqlmock.NewRows([]string{"id", "real_name", "email", "student_id", "group_id"}).AddRow(1, "甲", "a@example.com", "001", 7))
	result, err := svc.Resolve(context.Background(), CustomRecipientInput{Mode: "group", Values: []string{"7", "8"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Recipients) != 1 || result.Recipients[0].UserID != 1 || len(result.Issues) != 1 || result.Issues[0].Value != "8" {
		t.Fatalf("unexpected preview: %#v", result)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

const customTestRequestID = "01234567-89ab-4cde-8fab-0123456789ab"

func TestCustomEmailSendsInlineImageAndRecordsReceipt(t *testing.T) {
	svc, mock, mailer := newCustomEmailTestService(t)
	mock.ExpectQuery("SELECT .* FROM `users` WHERE .*id = .*status =").
		WillReturnRows(sqlmock.NewRows([]string{"id", "email", "real_name", "status"}).AddRow(5, "a@example.com", "甲", 1))
	mock.ExpectQuery("SELECT .* FROM `audit_logs` WHERE .*JSON_UNQUOTE").WillReturnRows(sqlmock.NewRows([]string{"id", "metadata"}))
	mock.ExpectBegin()
	mock.ExpectExec("INSERT INTO `audit_logs`").WillReturnResult(sqlmock.NewResult(10, 1))
	mock.ExpectCommit()
	var img bytes.Buffer
	if err := png.Encode(&img, image.NewRGBA(image.Rect(0, 0, 10, 10))); err != nil {
		t.Fatal(err)
	}
	result, err := svc.Send(context.Background(), 7, "127.0.0.1", CustomEmailInput{Recipient: CustomRecipient{UserID: 5, Email: "a@example.com", Name: "ignored"}, Subject: "通知", Body: "{{name}}，你好", Image: img.Bytes(), RequestID: customTestRequestID})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Accepted || !result.Recorded || result.Receipt != "provider-receipt" || len(mailer.messages) != 1 {
		t.Fatalf("unexpected result: %#v", result)
	}
	message := mailer.messages[0]
	if message.To != "a@example.com" || message.Text != "甲，你好" || message.InlineImageType != "image/png" || !bytes.Equal(message.InlineImage, img.Bytes()) || mailer.keys[0] != customEmailKey(customTestRequestID, message.To) {
		t.Fatalf("unexpected message: %#v", message)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestCustomEmailAcceptedReceiptPreventsResend(t *testing.T) {
	svc, mock, mailer := newCustomEmailTestService(t)
	metadata, _ := json.Marshal(CustomEmailResult{Email: "a@example.com", Subject: "通知", Accepted: true, Receipt: "existing-receipt", RequestID: customTestRequestID})
	mock.ExpectQuery("SELECT .* FROM `audit_logs` WHERE .*JSON_UNQUOTE").WillReturnRows(sqlmock.NewRows([]string{"id", "metadata"}).AddRow(1, string(metadata)))
	result, err := svc.Send(context.Background(), 7, "", CustomEmailInput{Recipient: CustomRecipient{Email: "a@example.com"}, Subject: "通知", Body: "你好", RequestID: customTestRequestID})
	if err != nil || !result.Accepted || !result.Recorded || result.Receipt != "existing-receipt" || len(mailer.messages) != 0 {
		t.Fatalf("unexpected result: %#v, %v", result, err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestCustomEmailFailureIsRecordedWithoutFalseAcceptance(t *testing.T) {
	svc, mock, mailer := newCustomEmailTestService(t)
	mailer.err = errors.New("provider unavailable")
	mock.ExpectQuery("SELECT .* FROM `audit_logs` WHERE .*JSON_UNQUOTE").WillReturnRows(sqlmock.NewRows([]string{"id", "metadata"}))
	mock.ExpectBegin()
	mock.ExpectExec("INSERT INTO `audit_logs`").WillReturnResult(sqlmock.NewResult(10, 1))
	mock.ExpectCommit()
	result, err := svc.Send(context.Background(), 7, "", CustomEmailInput{Recipient: CustomRecipient{Email: "a@example.com"}, Subject: "通知", Body: "你好", RequestID: customTestRequestID})
	if err != nil || result.Accepted || !result.Recorded || result.Error != "provider unavailable" {
		t.Fatalf("unexpected result: %#v, %v", result, err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestCustomEmailRejectsInvalidImageAndHeader(t *testing.T) {
	svc, _, mailer := newCustomEmailTestService(t)
	base := CustomEmailInput{Recipient: CustomRecipient{Email: "a@example.com"}, Subject: "通知", Body: "你好", RequestID: customTestRequestID}
	for _, input := range []CustomEmailInput{
		{Recipient: base.Recipient, Subject: "通知\r\nBcc: x@example.com", Body: base.Body, RequestID: base.RequestID},
		{Recipient: base.Recipient, Subject: base.Subject, Body: base.Body, RequestID: base.RequestID, Image: []byte("not an image")},
		{Recipient: base.Recipient, Subject: base.Subject, Body: strings.Repeat("a", 10001), RequestID: base.RequestID},
	} {
		result, err := svc.Send(context.Background(), 7, "", input)
		var serviceErr *ServiceError
		if result != nil || !errors.As(err, &serviceErr) || serviceErr.Status != http.StatusBadRequest {
			t.Fatalf("unexpected result: %#v, %v", result, err)
		}
	}
	if len(mailer.messages) != 0 {
		t.Fatal("invalid message sent")
	}
}

func TestCustomEmailRejectsChangedAccountEmail(t *testing.T) {
	svc, mock, mailer := newCustomEmailTestService(t)
	mock.ExpectQuery("SELECT .* FROM `users` WHERE .*id = .*status =").
		WillReturnRows(sqlmock.NewRows([]string{"id", "email", "real_name", "status"}).AddRow(5, "changed@example.com", "甲", 1))
	result, err := svc.Send(context.Background(), 7, "", CustomEmailInput{Recipient: CustomRecipient{UserID: 5, Email: "a@example.com"}, Subject: "通知", Body: "你好", RequestID: customTestRequestID})
	var serviceErr *ServiceError
	if result != nil || !errors.As(err, &serviceErr) || serviceErr.Status != http.StatusConflict || len(mailer.messages) != 0 {
		t.Fatalf("unexpected result: %#v, %v", result, err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

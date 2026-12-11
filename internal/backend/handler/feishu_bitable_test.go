package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"tarsgo-backend/model"
	"tarsgo-backend/service/assignment"
)

type bitableTestRecord struct {
	ID     string         `json:"record_id"`
	Fields map[string]any `json:"fields"`
}

type bitableTestTransport struct {
	t           *testing.T
	records     map[string]bitableTestRecord
	createCount int
	updateCount int
	clientToken string
}

func (f *bitableTestTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	f.t.Helper()
	switch {
	case req.Method == http.MethodGet && strings.HasSuffix(req.URL.Path, "/records"):
		filter := req.URL.Query().Get("filter")
		match := regexp.MustCompile(`="([0-9]+)"`).FindStringSubmatch(filter)
		if len(match) != 2 {
			f.t.Fatalf("unexpected record filter %q", filter)
		}
		record, ok := f.records[match[1]]
		items := []bitableTestRecord{}
		if ok {
			items = append(items, record)
		}
		return testFeishuHTTPResponse(mustJSON(f.t, map[string]any{"code": 0, "data": map[string]any{"items": items, "has_more": false}})), nil
	case req.Method == http.MethodPost && strings.HasSuffix(req.URL.Path, "/records"):
		var payload struct {
			Fields map[string]any `json:"fields"`
		}
		if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
			f.t.Fatal(err)
		}
		submissionID := fmt.Sprint(payload.Fields[bitableFieldSubmissionID])
		f.createCount++
		f.clientToken = req.URL.Query().Get("client_token")
		f.records[submissionID] = bitableTestRecord{ID: "rec_" + submissionID, Fields: payload.Fields}
		return testFeishuHTTPResponse(`{"code":0,"data":{"record":{"record_id":"rec_test"}}}`), nil
	case req.Method == http.MethodPut && strings.Contains(req.URL.Path, "/records/"):
		var payload struct {
			Fields map[string]any `json:"fields"`
		}
		if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
			f.t.Fatal(err)
		}
		recordID := req.URL.Path[strings.LastIndex(req.URL.Path, "/")+1:]
		f.updateCount++
		for id, record := range f.records {
			if record.ID != recordID {
				continue
			}
			for key, value := range payload.Fields {
				record.Fields[key] = value
			}
			f.records[id] = record
		}
		return testFeishuHTTPResponse(`{"code":0,"data":{"record":{"record_id":"rec_test"}}}`), nil
	default:
		f.t.Fatalf("unexpected Bitable request %s %s", req.Method, req.URL)
		return nil, fmt.Errorf("unexpected Bitable request")
	}
}

func TestBitableSubmissionUpsertIsIdempotent(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	transport := &bitableTestTransport{t: t, records: map[string]bitableTestRecord{}}
	h.client = &http.Client{Transport: transport}

	item := assignment.AssignmentView{ID: 9, GroupName: "视觉组", Title: "图像作业"}
	member := assignment.AssignmentMemberView{Name: "测试成员"}
	submission := assignment.SubmissionView{ID: 123, Attempt: 1, SubmittedAt: time.Date(2026, 11, 6, 3, 0, 0, 0, time.UTC)}
	created, err := h.upsertBitableSubmission(t.Context(), "token", assignment.Actor{ID: 7, RoleName: model.RoleNameAdmin}, item, member, submission, true, true, nil)
	if err != nil || !created {
		t.Fatalf("first sync created=%t err=%v", created, err)
	}
	created, err = h.upsertBitableSubmission(t.Context(), "token", assignment.Actor{ID: 7, RoleName: model.RoleNameAdmin}, item, member, submission, true, true, nil)
	if err != nil || created {
		t.Fatalf("second sync created=%t err=%v", created, err)
	}
	if transport.createCount != 1 || transport.updateCount != 1 || len(transport.records) != 1 {
		t.Fatalf("repeat sync made duplicate rows: creates=%d updates=%d rows=%d", transport.createCount, transport.updateCount, len(transport.records))
	}
	if transport.clientToken != bitableClientToken(submission.ID) {
		t.Fatalf("create did not use the stable submission idempotency token: %q", transport.clientToken)
	}
	row := transport.records["123"]
	if row.Fields[bitableFieldAssignment] != "图像作业" || row.Fields[bitableFieldSubmitter] != "测试成员" || row.Fields[bitableFieldStatus] != "待批改" || row.Fields[bitableFieldCurrent] != true {
		t.Fatalf("row fields do not reflect the submitted site record: %#v", row.Fields)
	}
	if _, exists := row.Fields["评分入口"]; exists {
		t.Fatal("upsert still writes the obsolete fixed-reviewer link")
	}
}

func TestBitableHistoryWritesLatestBeforeOlderSubmissions(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	transport := &bitableTestTransport{t: t, records: map[string]bitableTestRecord{}}
	h.client = &http.Client{Transport: transport}
	first := assignment.SubmissionView{ID: 11, Attempt: 1, SubmittedAt: time.Date(2026, 11, 5, 3, 0, 0, 0, time.UTC)}
	latest := assignment.SubmissionView{ID: 12, Attempt: 2, SubmittedAt: time.Date(2026, 11, 6, 3, 0, 0, 0, time.UTC)}
	member := assignment.AssignmentMemberView{Name: "测试成员", LatestSubmission: &latest, Submissions: []assignment.SubmissionView{first, latest}}
	created, updated, err := h.syncBitableHistory(t.Context(), "token", assignment.Actor{ID: 7, RoleName: model.RoleNameAdmin}, assignment.AssignmentView{ID: 9, GroupName: "视觉组", Title: "图像作业"}, member)
	if err != nil || created != 2 || updated != 0 {
		t.Fatalf("sync history created=%d updated=%d err=%v", created, updated, err)
	}
	if transport.records["12"].Fields[bitableFieldCurrent] != true || transport.records["11"].Fields[bitableFieldCurrent] != false {
		t.Fatalf("latest submission view is wrong: latest=%#v old=%#v", transport.records["12"].Fields, transport.records["11"].Fields)
	}
}

func TestParseBitableReconcileScopeRequiresPositiveAssignmentAndMemberIDs(t *testing.T) {
	for _, tc := range []struct {
		name         string
		query        url.Values
		wantAssignID uint64
		wantMemberID uint64
		wantOK       bool
	}{
		{name: "valid scope", query: url.Values{"assignmentId": {"12"}, "memberId": {"972"}}, wantAssignID: 12, wantMemberID: 972, wantOK: true},
		{name: "missing member", query: url.Values{"assignmentId": {"12"}}, wantAssignID: 12},
		{name: "zero assignment", query: url.Values{"assignmentId": {"0"}, "memberId": {"972"}}, wantMemberID: 972},
		{name: "malformed member", query: url.Values{"assignmentId": {"12"}, "memberId": {"test"}}, wantAssignID: 12},
	} {
		t.Run(tc.name, func(t *testing.T) {
			assignmentID, memberID, ok := parseBitableReconcileScope(tc.query)
			if assignmentID != tc.wantAssignID || memberID != tc.wantMemberID || ok != tc.wantOK {
				t.Fatalf("parse scope=(%d,%d,%t), want (%d,%d,%t)", assignmentID, memberID, ok, tc.wantAssignID, tc.wantMemberID, tc.wantOK)
			}
		})
	}
}

func TestBitableReviewUpdateDoesNotReuploadAttachments(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	transport := &bitableTestTransport{t: t, records: map[string]bitableTestRecord{
		"123": {
			ID: "rec_123",
			Fields: map[string]any{
				bitableFieldSubmissionID: "123",
				bitableFieldAttachments:  []map[string]any{{"file_token": "box_pdf", "name": "homework.pdf", "size": 7}},
			},
		},
	}}
	h.client = &http.Client{Transport: transport}
	score := uint8(95)
	submission := assignment.SubmissionView{
		ID: 123, Attempt: 1, SubmittedAt: time.Now(),
		Files:   []assignment.FileView{{ID: 77, FileName: "homework.pdf", Size: 7}},
		Reviews: []assignment.ReviewView{{Score: &score, Decision: model.AssignmentReviewPassed, Comment: "通过"}},
	}
	_, err := h.upsertBitableSubmission(t.Context(), "token", assignment.Actor{ID: 7, RoleName: model.RoleNameAdmin}, assignment.AssignmentView{ID: 9, GroupName: "视觉组", Title: "图像作业"}, assignment.AssignmentMemberView{Name: "测试成员"}, submission, true, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	if transport.createCount != 0 || transport.updateCount != 1 || len(transport.records) != 1 {
		t.Fatalf("review update made unexpected writes: creates=%d updates=%d", transport.createCount, transport.updateCount)
	}
	row := transport.records["123"]
	if row.Fields[bitableFieldStatus] != "通过" || row.Fields[bitableFieldScore] != float64(95) || row.Fields[bitableFieldComment] != "通过" {
		t.Fatalf("review values were not synced from the website: %#v", row.Fields)
	}
	attachments, ok := row.Fields[bitableFieldAttachments].([]map[string]any)
	if !ok || len(attachments) != 1 || attachments[0]["file_token"] != "box_pdf" {
		t.Fatalf("existing attachment was changed during the review callback: %#v", row.Fields[bitableFieldAttachments])
	}
}

func TestBitableReviewSyncRunsOutsideTheCardCallbackPath(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	started := make(chan struct{}, 1)
	release := make(chan struct{})
	finished := make(chan map[string]any, 1)
	h.client = &http.Client{Transport: feishuTransportFunc(func(req *http.Request) (*http.Response, error) {
		switch {
		case strings.HasSuffix(req.URL.Path, "/tenant_access_token/internal"):
			return testFeishuHTTPResponse(`{"code":0,"tenant_access_token":"token"}`), nil
		case req.Method == http.MethodGet && strings.HasSuffix(req.URL.Path, "/records"):
			started <- struct{}{}
			<-release
			return testFeishuHTTPResponse(`{"code":0,"data":{"items":[{"record_id":"rec_123","fields":{"提交 ID":"123"}}],"has_more":false}}`), nil
		case req.Method == http.MethodPut && strings.Contains(req.URL.Path, "/records/rec_123"):
			var payload struct {
				Fields map[string]any `json:"fields"`
			}
			if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
				return nil, err
			}
			finished <- payload.Fields
			return testFeishuHTTPResponse(`{"code":0,"data":{"record":{"record_id":"rec_123"}}}`), nil
		default:
			return nil, fmt.Errorf("unexpected Feishu request %s %s", req.Method, req.URL)
		}
	})}
	score := uint8(88)
	submission := assignment.SubmissionView{
		ID: 123, Attempt: 1, SubmittedAt: time.Now(),
		Reviews: []assignment.ReviewView{{Score: &score, Decision: model.AssignmentReviewPassed, Comment: "看板回写"}},
	}
	member := assignment.AssignmentMemberView{Name: "测试成员", LatestSubmission: &submission}
	callDone := make(chan struct{})
	go func() {
		h.syncBitableReviewAsync(assignment.Actor{ID: 7, RoleName: model.RoleNameAdmin}, assignment.AssignmentView{ID: 9, GroupName: "视觉组", Title: "图像作业"}, member)
		close(callDone)
	}()
	select {
	case <-callDone:
	case <-time.After(500 * time.Millisecond):
		close(release)
		<-callDone
		t.Fatal("review callback path waited for Bitable")
	}
	select {
	case <-started:
	case <-time.After(time.Second):
		close(release)
		t.Fatal("background Bitable sync did not start")
	}
	close(release)
	select {
	case fields := <-finished:
		if fields[bitableFieldStatus] != "通过" || fields[bitableFieldScore] != float64(88) || fields[bitableFieldComment] != "看板回写" {
			t.Fatalf("background sync did not write the website review: %#v", fields)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("background Bitable sync did not finish")
	}
}

func TestBitableReviewValuesUseLatestWebsiteReview(t *testing.T) {
	passedScore := uint8(94)
	redoScore := uint8(81)
	for _, tc := range []struct {
		name       string
		submission assignment.SubmissionView
		status     string
		score      any
		comment    string
	}{
		{name: "pending", submission: assignment.SubmissionView{}, status: "待批改", score: nil, comment: ""},
		{name: "latest review", submission: assignment.SubmissionView{Reviews: []assignment.ReviewView{
			{Score: &passedScore, Decision: model.AssignmentReviewPassed, Comment: "首次"},
			{Score: &redoScore, Decision: model.AssignmentReviewNeedsRedo, Comment: "补充第二张图"},
		}}, status: "需返修", score: redoScore, comment: "补充第二张图"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, score, comment := bitableReviewValues(tc.submission)
			if status != tc.status || score != tc.score || comment != tc.comment {
				t.Fatalf("got status=%q score=%#v comment=%q", status, score, comment)
			}
		})
	}
}

func TestBitableUploadUsesAttachmentMediaAPIAndOriginalFilename(t *testing.T) {
	for _, tc := range []struct {
		name       string
		fileName   string
		parentType string
	}{
		{name: "PDF", fileName: "sample.pdf", parentType: "bitable_file"},
		{name: "image", fileName: "sample.png", parentType: "bitable_image"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := testFeishuHandler()
			h.cfg.BitableAppToken = "basc_test"
			h.client = &http.Client{Transport: feishuTransportFunc(func(req *http.Request) (*http.Response, error) {
				if req.Method != http.MethodPost || req.URL.Path != "/open-apis/drive/v1/medias/upload_all" {
					t.Fatalf("unexpected media request %s %s", req.Method, req.URL)
				}
				mediaRequest, err := req.MultipartReader()
				if err != nil {
					t.Fatal(err)
				}
				fields := map[string]string{}
				var fileContent []byte
				var fileName string
				for {
					part, err := mediaRequest.NextPart()
					if err == io.EOF {
						break
					}
					if err != nil {
						t.Fatal(err)
					}
					content, err := io.ReadAll(part)
					if err != nil {
						t.Fatal(err)
					}
					if part.FormName() == "file" {
						fileName = part.FileName()
						fileContent = content
					} else {
						fields[part.FormName()] = string(content)
					}
				}
				expectedExtra := `{"drive_route_token":"basc_test"}`
				if fields["extra"] != expectedExtra {
					return testFeishuHTTPResponse(`{"code":1061002,"msg":"params error."}`), nil
				}
				if fields["parent_type"] != tc.parentType || fields["parent_node"] != "basc_test" || fields["file_name"] != tc.fileName || fileName != tc.fileName || fields["size"] != strconv.Itoa(len("file body")) || string(fileContent) != "file body" {
					t.Errorf("incorrect Bitable upload multipart fields=%#v file=%q body=%q", fields, fileName, fileContent)
				}
				return testFeishuHTTPResponse(`{"code":0,"data":{"file_token":"box_test"}}`), nil
			})}
			token, err := h.uploadBitableFile(t.Context(), "token", assignment.FileView{FileName: tc.fileName, Size: int64(len("file body"))}, strings.NewReader("file body"))
			if err != nil || token != "box_test" {
				t.Fatalf("upload token=%q err=%v", token, err)
			}
		})
	}
}

func TestBitableLargeAttachmentUsesChunkedMediaUpload(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	content := bytes.Repeat([]byte("x"), bitableMediaUploadLimit+1)
	const blockSize = 4 << 20
	wantBlockNum := (len(content) + blockSize - 1) / blockSize
	var nextSeq int
	var uploadID string
	h.client = &http.Client{Transport: feishuTransportFunc(func(req *http.Request) (*http.Response, error) {
		switch req.URL.Path {
		case "/open-apis/drive/v1/medias/upload_prepare":
			if req.Method != http.MethodPost || req.Header.Get("Content-Type") != "application/json; charset=utf-8" {
				t.Fatalf("unexpected prepare request: %s %s content-type=%q", req.Method, req.URL, req.Header.Get("Content-Type"))
			}
			var payload struct {
				FileName   string `json:"file_name"`
				ParentType string `json:"parent_type"`
				ParentNode string `json:"parent_node"`
				Size       int    `json:"size"`
				Extra      string `json:"extra"`
			}
			if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
			if payload.FileName != "large.zip" || payload.ParentType != "bitable_file" || payload.ParentNode != "basc_test" || payload.Size != len(content) || payload.Extra != `{"drive_route_token":"basc_test"}` {
				t.Fatalf("incorrect chunked upload prepare request: %#v", payload)
			}
			uploadID = "upload_test"
			return testFeishuHTTPResponse(fmt.Sprintf(`{"code":0,"data":{"upload_id":%q,"block_size":%d,"block_num":%d}}`, uploadID, blockSize, wantBlockNum)), nil
		case "/open-apis/drive/v1/medias/upload_part":
			if req.Method != http.MethodPost {
				t.Fatalf("unexpected part method %s", req.Method)
			}
			reader, err := req.MultipartReader()
			if err != nil {
				t.Fatal(err)
			}
			fields := map[string]string{}
			var partContent []byte
			for {
				part, err := reader.NextPart()
				if err == io.EOF {
					break
				}
				if err != nil {
					t.Fatal(err)
				}
				data, err := io.ReadAll(part)
				if err != nil {
					t.Fatal(err)
				}
				if part.FormName() == "file" {
					partContent = data
				} else {
					fields[part.FormName()] = string(data)
				}
			}
			seq, err := strconv.Atoi(fields["seq"])
			if err != nil {
				t.Fatal(err)
			}
			start := seq * blockSize
			end := start + blockSize
			if end > len(content) {
				end = len(content)
			}
			if fields["upload_id"] != uploadID || seq != nextSeq || fields["size"] != strconv.Itoa(end-start) || !bytes.Equal(partContent, content[start:end]) {
				t.Fatalf("invalid chunk seq=%d expected=%d fields=%#v bytes=%d", seq, nextSeq, fields, len(partContent))
			}
			nextSeq++
			return testFeishuHTTPResponse(`{"code":0,"data":{}}`), nil
		case "/open-apis/drive/v1/medias/upload_finish":
			if nextSeq != wantBlockNum {
				t.Fatalf("finish called after %d of %d chunks", nextSeq, wantBlockNum)
			}
			var payload struct {
				UploadID string `json:"upload_id"`
				BlockNum int    `json:"block_num"`
			}
			if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
			if payload.UploadID != uploadID || payload.BlockNum != wantBlockNum {
				t.Fatalf("incorrect chunked upload finish request: %#v", payload)
			}
			return testFeishuHTTPResponse(`{"code":0,"data":{"file_token":"box_large"}}`), nil
		default:
			t.Fatalf("unexpected media request %s %s", req.Method, req.URL)
			return nil, fmt.Errorf("unexpected media request")
		}
	})}

	token, err := h.uploadBitableFile(t.Context(), "token", assignment.FileView{FileName: "large.zip", Size: int64(len(content))}, bytes.NewReader(content))
	if err != nil || token != "box_large" {
		t.Fatalf("chunked upload token=%q err=%v", token, err)
	}
}

func TestBitableAttachmentFailureKeepsOtherFilesAndExistingCopies(t *testing.T) {
	h := testFeishuHandler()
	var uploaded []string
	h.client = &http.Client{Transport: feishuTransportFunc(func(req *http.Request) (*http.Response, error) {
		if req.Method != http.MethodPost || req.URL.Path != "/open-apis/drive/v1/medias/upload_all" {
			return nil, fmt.Errorf("unexpected request %s %s", req.Method, req.URL)
		}
		if err := req.ParseMultipartForm(1 << 20); err != nil {
			t.Fatal(err)
		}
		name := req.FormValue("file_name")
		uploaded = append(uploaded, name)
		if name == "broken.pdf" {
			return testFeishuHTTPResponse(`{"code":1254000,"msg":"upload failed"}`), nil
		}
		return testFeishuHTTPResponse(`{"code":0,"data":{"file_token":"box_image"}}`), nil
	})}
	files := []assignment.FileView{
		{ID: 1, FileName: "kept.pdf", Size: 4},
		{ID: 2, FileName: "broken.pdf", Size: 5},
		{ID: 3, FileName: "next.png", Size: 4},
	}
	previous, err := json.Marshal([]bitableAttachment{{FileToken: "box_kept", Name: "kept.pdf", Size: 4}})
	if err != nil {
		t.Fatal(err)
	}
	upload := h.uploadBitableAttachments(t.Context(), "token", assignment.Actor{ID: 7}, assignment.SubmissionView{ID: 99, Files: files}, func(_ context.Context, _ assignment.Actor, id uint64) (*assignment.Download, error) {
		byID := map[uint64]*assignment.Download{
			1: mockAttachment("kept.pdf", "keep"),
			2: mockAttachment("broken.pdf", "error"),
			3: mockAttachment("next.png", "next"),
		}
		return byID[id], nil
	}, previous)
	if upload.err == nil || !strings.Contains(upload.err.Error(), "file 2") {
		t.Fatalf("failed file should be reported for repair: %v", upload.err)
	}
	if strings.Join(uploaded, ",") != "broken.pdf,next.png" {
		t.Fatalf("upload did not retain and continue in submission order: %v", uploaded)
	}
	want := []map[string]string{{"file_token": "box_kept"}, {"file_token": "box_image"}}
	if fmt.Sprint(upload.tokens) != fmt.Sprint(want) {
		t.Fatalf("partial sync discarded an existing attachment or missed later file: got=%v want=%v", upload.tokens, want)
	}
}

func TestBitableRecordStillCreatesWhenOneAttachmentUploadFails(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	var createdFields map[string]json.RawMessage
	h.client = &http.Client{Transport: feishuTransportFunc(func(req *http.Request) (*http.Response, error) {
		switch {
		case req.Method == http.MethodGet && strings.HasSuffix(req.URL.Path, "/records"):
			return testFeishuHTTPResponse(`{"code":0,"data":{"items":[],"has_more":false}}`), nil
		case req.Method == http.MethodPost && req.URL.Path == "/open-apis/drive/v1/medias/upload_all":
			if err := req.ParseMultipartForm(1 << 20); err != nil {
				t.Fatal(err)
			}
			if req.FormValue("file_name") == "broken.pdf" {
				return testFeishuHTTPResponse(`{"code":1254000,"msg":"upload failed"}`), nil
			}
			return testFeishuHTTPResponse(`{"code":0,"data":{"file_token":"box_image"}}`), nil
		case req.Method == http.MethodPost && strings.HasSuffix(req.URL.Path, "/records"):
			var payload struct {
				Fields map[string]json.RawMessage `json:"fields"`
			}
			if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
			createdFields = payload.Fields
			return testFeishuHTTPResponse(`{"code":0,"data":{"record":{"record_id":"rec_88"}}}`), nil
		default:
			return nil, fmt.Errorf("unexpected request %s %s", req.Method, req.URL)
		}
	})}
	files := []assignment.FileView{
		{ID: 1, FileName: "broken.pdf", Size: 5},
		{ID: 2, FileName: "following.png", Size: 4},
	}
	contents := map[uint64]*assignment.Download{
		1: mockAttachment("broken.pdf", "error"),
		2: mockAttachment("following.png", "next"),
	}
	openFile := func(_ context.Context, _ assignment.Actor, fileID uint64) (*assignment.Download, error) {
		return contents[fileID], nil
	}
	created, err := h.upsertBitableSubmission(t.Context(), "token", assignment.Actor{ID: 7, RoleName: model.RoleNameAdmin}, assignment.AssignmentView{ID: 9, GroupName: "视觉组", Title: "图像作业"}, assignment.AssignmentMemberView{Name: "测试成员"}, assignment.SubmissionView{ID: 88, Attempt: 1, SubmittedAt: time.Now(), Files: files}, true, true, openFile)
	if !created || err == nil || !strings.Contains(err.Error(), "file 1") {
		t.Fatalf("partial upload should create the row and report repair need: created=%t err=%v", created, err)
	}
	var attachments []map[string]string
	if err := json.Unmarshal(createdFields[bitableFieldAttachments], &attachments); err != nil {
		t.Fatal(err)
	}
	if len(attachments) != 1 || attachments[0]["file_token"] != "box_image" {
		t.Fatalf("record lost the attachment that uploaded successfully: %#v", attachments)
	}
}

func TestBitableCreateRequestFailureIsSurfaced(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	h.client = &http.Client{Transport: feishuTransportFunc(func(req *http.Request) (*http.Response, error) {
		if req.Method == http.MethodGet {
			return testFeishuHTTPResponse(`{"code":0,"data":{"items":[],"has_more":false}}`), nil
		}
		return testFeishuHTTPResponse(`{"code":1254290,"msg":"rate limit"}`), nil
	})}
	_, err := h.upsertBitableSubmission(t.Context(), "token", assignment.Actor{ID: 7, RoleName: model.RoleNameAdmin}, assignment.AssignmentView{ID: 9, GroupName: "视觉组", Title: "图像作业"}, assignment.AssignmentMemberView{Name: "测试成员"}, assignment.SubmissionView{ID: 123, Attempt: 1, SubmittedAt: time.Now()}, true, true, nil)
	if err == nil || !strings.Contains(err.Error(), "1254290") {
		t.Fatalf("Bitable API failure not surfaced for caller logging: %v", err)
	}
}

func TestBitableWorkflowTokenIsBoundToTheConfiguredBoard(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	first := h.bitableWorkflowToken()
	if len(first) != 64 {
		t.Fatalf("workflow token length=%d, want hex SHA-256 token", len(first))
	}
	h.cfg.BitableTableID = "other-table"
	if first == h.bitableWorkflowToken() {
		t.Fatal("workflow token was not scoped to the configured board table")
	}
}

func TestEnsureBitableReaderAddsTheOpenIDOnce(t *testing.T) {
	h := testFeishuHandler()
	h.cfg.BitableAppToken = "basc_test"
	h.cfg.BitableTableID = "tbl_test"
	added := false
	addCount := 0
	h.client = &http.Client{Transport: feishuTransportFunc(func(req *http.Request) (*http.Response, error) {
		switch {
		case req.URL.Path == "/open-apis/auth/v3/tenant_access_token/internal":
			return testFeishuHTTPResponse(`{"code":0,"tenant_access_token":"token"}`), nil
		case req.Method == http.MethodGet && strings.HasSuffix(req.URL.Path, "/roles"):
			return testFeishuHTTPResponse(`{"code":0,"data":{"items":[{"role_id":"rol_read","role_name":"培训队员只读"}],"has_more":false}}`), nil
		case req.Method == http.MethodGet && strings.HasSuffix(req.URL.Path, "/roles/rol_read/members"):
			items := `[]`
			if added {
				items = `[{"member_id":"ou_trainer","member_id_type":"open_id"}]`
			}
			return testFeishuHTTPResponse(fmt.Sprintf(`{"code":0,"data":{"items":%s,"has_more":false}}`, items)), nil
		case req.Method == http.MethodPost && strings.HasSuffix(req.URL.Path, "/roles/rol_read/members/batch_create"):
			var payload struct {
				MemberList []struct {
					ID   string `json:"id"`
					Type string `json:"type"`
				} `json:"member_list"`
			}
			if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
			if len(payload.MemberList) != 1 || payload.MemberList[0].ID != "ou_trainer" || payload.MemberList[0].Type != "open_id" {
				t.Fatalf("unexpected Bitable reader grant: %#v", payload)
			}
			added = true
			addCount++
			return testFeishuHTTPResponse(`{"code":0,"data":{}}`), nil
		default:
			return nil, fmt.Errorf("unexpected Bitable reader request %s %s", req.Method, req.URL)
		}
	})}
	for range 2 {
		if err := h.ensureBitableReader(t.Context(), "ou_trainer"); err != nil {
			t.Fatal(err)
		}
	}
	if addCount != 1 {
		t.Fatalf("reader membership is not idempotent: add calls=%d", addCount)
	}
}

func TestBitableClientTokenIsStableUUIDv4(t *testing.T) {
	first := bitableClientToken(456)
	if first != bitableClientToken(456) || regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$`).FindString(first) == "" {
		t.Fatalf("client token is not a stable uuidv4: %q", first)
	}
	if first == bitableClientToken(457) {
		t.Fatal("different submission IDs must use different idempotency keys")
	}
}

func mustJSON(t *testing.T, value any) string {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

type attachmentReader struct{ *strings.Reader }

func (attachmentReader) Close() error { return nil }
func mockAttachment(name, content string) *assignment.Download {
	return &assignment.Download{FileName: name, Size: int64(len(content)), Reader: attachmentReader{strings.NewReader(content)}}
}

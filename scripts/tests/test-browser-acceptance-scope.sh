#!/usr/bin/env bash
set -euo pipefail

scope="$(cd "$(dirname "$0")/.." && pwd)/browser-acceptance-scope.sh"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
git init -q
git config user.name "Acceptance Scope Test"
git config user.email "scope@test.invalid"
git commit -qm baseline --allow-empty

commit_file() {
    mkdir -p "$(dirname "$1")"
    printf '%s\n' "$1" > "$1"
    git add -- "$1"
    git commit -qm "$1"
}

expect_scope() {
    local base="$1" expected
    expected="$(printf 'pixel=%s\nrmuc=%s\nworkbench=%s' "$2" "$3" "$4")"
    local actual
    actual="$(bash "$scope" "$base")"
    if [[ "$actual" != "$expected" ]]; then
        printf 'Expected:\n%s\nActual:\n%s\n' "$expected" "$actual" >&2
        exit 1
    fi
}

commit_file internal/frontend/app/routes/pixel-jijia-arena.tsx
expect_scope '' false true false
commit_file public/assets/pixel-jijia/rmuc-2027-arena-abcd.glb.gz
expect_scope '' false true false
commit_file internal/frontend/app/lib/rmuc-3d-scene.ts
expect_scope '' false true false
commit_file internal/frontend/app/routes/pixel-jijia.tsx
expect_scope '' true false false
commit_file public/assets/pixel-jijia/campus-buildings-v3.png
expect_scope '' true false false
commit_file internal/frontend/app/routes/dashboard/operations-works.tsx
expect_scope '' false false true
commit_file internal/frontend/app/lib/auth-client.ts
expect_scope '' true true true
commit_file internal/frontend/app/routes/login.tsx
expect_scope '' false true false
commit_file internal/frontend/app/components/navbar.tsx
expect_scope '' false true false
commit_file internal/frontend/app/components/account-session-choices.tsx
expect_scope '' false true false
commit_file scripts/tests/test-database-integration.py
expect_scope '' true true true
commit_file internal/backend/database/migrations.go
expect_scope '' true true true
commit_file docs/README.md
expect_scope '' false false false

# A push containing two commits must not miss the first commit.
before="$(git rev-parse HEAD)"
commit_file internal/backend/handler/rmuc_progress.go
commit_file docs/CHANGELOG.md
expect_scope "$before" false true false
expect_scope '' false false false

# CI's depth-two checkout must fetch the earlier push base when necessary.
git clone -q --depth 2 "file://$tmp" "$tmp/shallow"
(
    cd "$tmp/shallow"
    if git cat-file -e "$before^{commit}" 2>/dev/null; then
        echo "Shallow fixture unexpectedly contains the push base." >&2
        exit 1
    fi
    expect_scope "$before" false true false
)

# A rename must include both the old and new path families.
git mv internal/backend/handler/rmuc_progress.go internal/backend/handler/pixel_progress.go
git commit -qm rename
expect_scope '' true true false

# PR checkout uses a merge result, not the last candidate commit.
main_branch="$(git symbolic-ref --short HEAD)"
git checkout -qb candidate
commit_file internal/frontend/app/lib/rmuc-3d-camera.ts
git checkout -q "$main_branch"
commit_file internal/frontend/app/lib/operations-progress-client.ts
git merge -q --no-ff candidate -m merge
expect_scope '' false true false

# Missing history is conservative, never an accidental skip.
expect_scope 0000000000000000000000000000000000000000 true true true
echo "Browser acceptance scope tests passed."

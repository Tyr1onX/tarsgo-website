#!/usr/bin/env bash
set -euo pipefail

# PR checkout is the synthetic merge commit; its first parent is the base.
# Pushes must cover every commit since the previous main tip.
base=${1:-HEAD^1}
pixel=false
rmuc=false
workbench=false

if ! git cat-file -e "$base^{commit}" 2>/dev/null &&
   ! git fetch --no-tags --depth=1 origin "$base" >&2; then
    echo "Cannot resolve acceptance diff base; running all browser suites." >&2
    pixel=true
    rmuc=true
    workbench=true
elif ! changed=$(git diff --name-only --no-renames "$base" HEAD); then
    echo "Cannot determine acceptance changes; running all browser suites." >&2
    pixel=true
    rmuc=true
    workbench=true
else
    while IFS= read -r path; do
        case "$path" in
            scripts/browser-acceptance-scope.sh|scripts/tests/test-browser-acceptance*|scripts/tests/test-database-integration.py|.github/workflows/production-ops.yml|internal/frontend/app/lib/auth-client.ts|internal/frontend/app/lib/auth-session-cache.ts|internal/frontend/app/lib/api-client.ts|internal/frontend/app/root.tsx|internal/frontend/app/routes.ts|internal/backend/handler/auth.go|internal/backend/service/auth/*|internal/backend/router/router.go|internal/backend/database/migrations.go)
                pixel=true
                rmuc=true
                workbench=true
                ;;
            internal/frontend/app/routes/login.tsx|internal/frontend/app/components/auth-shell.tsx|internal/frontend/app/components/navbar.tsx|internal/frontend/app/components/account-session-choices.tsx|internal/frontend/app/routes/pixel-jijia-arena.tsx|internal/frontend/app/routes/pixel-jijia-arena.css|public/assets/pixel-jijia/rmuc-2027-arena-*.glb.gz|public/assets/pixel-jijia/rmuc-mechanisms-*.glb.gz|public/assets/pixel-jijia/rmuc-core-*.glb.gz|public/assets/pixel-jijia/rmuc-dart-*.glb.gz)
                rmuc=true
                ;;
            *)
                if [[ "$path" =~ (^|/)(pixel[-_]|pixelassets/) ]]; then pixel=true; fi
                if [[ "$path" =~ (^|/)(rmuc[-_]|rmul[-_])|test-rmuc-world-browser|pixel-jijia-arena|rmuc_progress ]]; then rmuc=true; fi
                if [[ "$path" =~ operations-works|operations-progress-client|dashboard/layout[.]tsx|test-workbench-browser ]]; then workbench=true; fi
                ;;
        esac
    done <<< "$changed"
fi

printf 'pixel=%s\nrmuc=%s\nworkbench=%s\n' "$pixel" "$rmuc" "$workbench"

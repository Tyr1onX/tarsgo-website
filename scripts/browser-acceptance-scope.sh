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
            # Global runtime/build and shared authentication/route contracts.
            scripts/browser-acceptance-scope.sh|scripts/tests/test-browser-acceptance*|scripts/tests/test-database-integration.py|.github/workflows/production-ops.yml|Makefile|internal/frontend/package.json|internal/frontend/pnpm-lock.yaml|internal/frontend/pnpm-workspace.yaml|internal/frontend/.nvmrc|internal/frontend/vite.config.ts|internal/frontend/react-router.config.ts|internal/frontend/tsconfig.json|internal/backend/go.mod|internal/backend/go.sum|internal/frontend/app/lib/auth-client.ts|internal/frontend/app/lib/auth-session-cache.ts|internal/frontend/app/lib/api-client.ts|internal/frontend/app/root.tsx|internal/frontend/app/routes.ts|internal/frontend/app/app.css|internal/frontend/app/lib/public-page-transition.ts|internal/frontend/app/lib/community-scroll-restoration.ts|internal/frontend/app/lib/community-experience-sync.ts|internal/frontend/app/lib/weekly-dashboard-cache.ts|internal/frontend/app/components/theme-provider.tsx|internal/frontend/app/components/brand-loader.*|internal/backend/handler/auth.go|internal/backend/service/auth/*|internal/backend/service/usergroup/*|internal/backend/middleware/*|internal/backend/config/*|internal/backend/model/user.go|internal/backend/model/role.go|internal/backend/model/auth_session.go|internal/backend/model/oauth_account.go|internal/backend/model/user_group*.go|internal/backend/router/router.go|internal/backend/router/frontend.go|internal/backend/database/migrations.go|internal/backend/database/mysql.go|internal/backend/database/acceptance_seed.go)
                pixel=true
                rmuc=true
                workbench=true
                ;;
            internal/frontend/app/lib/experience-navigation.ts)
                pixel=true
                rmuc=true
                ;;
            internal/frontend/app/components/account-session-choices.tsx|internal/frontend/app/components/site-logo.tsx|internal/frontend/app/components/theme-control.tsx)
                rmuc=true
                workbench=true
                ;;
            internal/frontend/app/lib/dashboard-navigation.ts|internal/frontend/app/lib/dashboard-auth-flow.ts|internal/frontend/app/lib/user-group-client.ts|internal/frontend/app/components/dashboard-section-navigation.tsx|internal/frontend/app/components/dashboard-steady-ui.tsx)
                workbench=true
                ;;
            internal/frontend/app/routes/login.tsx|internal/frontend/app/components/auth-shell.tsx|internal/frontend/app/components/navbar.tsx|internal/frontend/app/routes/pixel-jijia-arena.tsx|internal/frontend/app/routes/pixel-jijia-arena.css|public/assets/pixel-jijia/rmuc-2027-arena-*.glb.gz|public/assets/pixel-jijia/rmuc-mechanisms-*.glb.gz|public/assets/pixel-jijia/rmuc-core-*.glb.gz|public/assets/pixel-jijia/rmuc-dart-*.glb.gz)
                rmuc=true
                ;;
            *)
                if [[ "$path" =~ (^|/)(pixel[-_]|pixelassets/) ]]; then pixel=true; fi
                if [[ "$path" =~ (^|/)(rmuc[-_]|rmul[-_])|test-rmuc-world-browser|pixel-jijia-arena|rmuc_progress ]]; then rmuc=true; fi
                if [[ "$path" =~ operations-works|operations-work-detail[.]tsx|operations_production[.]go|operations[-_]progress|dashboard/layout[.]tsx|test-workbench-browser ]]; then workbench=true; fi
                ;;
        esac
    done <<< "$changed"
fi

printf 'pixel=%s\nrmuc=%s\nworkbench=%s\n' "$pixel" "$rmuc" "$workbench"

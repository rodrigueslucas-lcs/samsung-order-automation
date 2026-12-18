// Keep each authenticated shell command exclusive with local auth maintenance.
def authShell(String command, boolean unix) {
  def commandFile = ".auth-lease-" + env.BUILD_TAG.replaceAll(/[^A-Za-z0-9_-]/, '_') + (unix ? '.sh' : '.cmd')
  writeFile file: commandFile, text: command
  def protectedCommand = "node scripts/auth-with-market-lease.cjs --market=" + params.MARKET.toLowerCase() + " --environment=" + params.ENVIRONMENT + " --shell=" + (unix ? 'sh' : 'cmd') + " --file=" + commandFile
  if (unix) { sh protectedCommand } else { bat protectedCommand }
}
def authSh(String command) { authShell(command, true) }
def authBat(String command) { authShell(command, false) }

pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '30', artifactNumToKeepStr: '15'))
    // MX #25 timed out during the last case. CO #30 and CL #30 finished testing
    // but hit the same global deadline publishing reports. Keep individual
    // test deadlines and the original budget for targeted builds.
    timeout(time: (params.MARKET == 'MX' || params.MARKET == 'CO' || params.MARKET == 'CL') && params.ENVIRONMENT == 'S2' && params.TEST_SUITE == 'official-p1' && !params.P1_TARGET_IDS?.trim() ? 120 : 75, unit: 'MINUTES')
    skipDefaultCheckout(true)
    preserveStashes(buildCount: 5)
  }

  parameters {
    choice(name: 'MARKET', choices: env.JOB_BASE_NAME ==~ /Samsung-SMB-(MX|PE|CO|CL)/ ? [env.JOB_BASE_NAME.tokenize('-').last()] : ['MX', 'PE', 'CL', 'CO'], description: 'SMB market / storefront target. Sibling market jobs are pinned to their own market; the original job keeps all four choices.')
    choice(name: 'ENVIRONMENT', choices: env.JOB_BASE_NAME ==~ /Samsung-SMB-(MX|PE|CO|CL)/ ? ['S2', 'S1'] : ['S1', 'S2'], description: 'Target staging environment. S1 = stg, S2 = stg2.')
    choice(name: 'TEST_SUITE', choices: env.JOB_BASE_NAME ==~ /Samsung-SMB-(MX|PE|CO|CL)/ ? ['official-p1', 'fast-guest', 'authenticated-safe', 'backoffice-safe', 'allure-smoke'] : ['fast-guest', 'authenticated-safe', 'official-p1', 'backoffice-safe', 'allure-smoke'], description: 'Execution profile. Functional suites use the shared Executive Dashboard + Playwright + Allure reporting standard.')
    choice(name: 'EXECUTION_MODE', choices: env.JOB_BASE_NAME ==~ /Samsung-SMB-(MX|PE|CO|CL)/ ? ['authorized-destructive', 'safe'] : ['safe', 'authorized-destructive'], description: 'Safety mode. Full official-p1 payment/order execution requires authorized-destructive.')
    choice(name: 'BROWSER_MODE', choices: ['headless', 'headed'], description: 'Browser mode. Headless is recommended on Jenkins.')
    choice(name: 'EVIDENCE_MODE', choices: env.JOB_BASE_NAME ==~ /Samsung-SMB-(MX|PE|CO|CL)/ ? ['screenshots-trace-video', 'screenshots-trace'] : ['screenshots-trace', 'screenshots-trace-video'], description: 'Evidence capture. Video requires FFmpeg on the Jenkins agent.')
    choice(name: 'AUTH_SOURCE', choices: ['session-bundle', 'legacy-files'], description: 'MX authenticated session source. session-bundle is the default and consumes the single ephemeral bundle managed by auth:refresh:mx + auth:publish:jenkins; legacy-files remains available only as a fallback.')
    string(name: 'P1_TARGET_IDS', defaultValue: '', description: 'Optional MX/PE/CL/CO official-p1 stabilization filter. Comma/space separated active SAM IDs. Leave empty for the full market P1.')
    string(name: 'CL_ORDER_CODE', defaultValue: '', description: 'SAM-24831 uses this SHIPPING_REQUESTED reference only in CL S1. S2 requires a new authorized guest order and checks its status after 5 to 10 minutes.')
  }

  environment {
    CI = '1'
    MX_QST_USE_EXISTING_AUTH = '1'
    MX_AUTH_AUTO_RENEW = '0'
    CL_AUTH_AUTO_RENEW = '0'
    ENABLE_ALLURE = '1'
    PLAYWRIGHT_BROWSERS_PATH = '0'
    NATIVE_ALLURE_PUBLISHED = '0'
  }

  stages {
    stage('01 · Build Context') {
      steps {
        script {
          def targetedIds = params.P1_TARGET_IDS?.trim()
            ? params.P1_TARGET_IDS.split(/[\\s,;]+/).findAll { it?.trim() }
            : []
          def p1Count = params.MARKET == 'MX' ? '29' : params.MARKET == 'PE' ? '28' : params.MARKET == 'CO' ? '28' : params.MARKET == 'CL' ? '31' : '—'
          def suiteLabel = [
            'fast-guest': 'FAST',
            'authenticated-safe': 'AUTH SAFE',
            'official-p1': targetedIds ? "P1 TARGETED · ${targetedIds.size()} TCs" : (p1Count == '—' ? 'P1' : "P1 · ${p1Count} TCs"),
            'backoffice-safe': 'BACKOFFICE',
            'allure-smoke': 'ALLURE SMOKE'
          ][params.TEST_SUITE] ?: params.TEST_SUITE.toUpperCase()
          def suiteFolder = [
            'fast-guest': 'fast',
            'authenticated-safe': 'auth',
            'official-p1': targetedIds ? 'qst-targeted' : 'qst',
            'backoffice-safe': 'backoffice',
            'allure-smoke': 'allure-smoke'
          ][params.TEST_SUITE]
          def marketLower = params.MARKET.toLowerCase()
          def artifactDir = params.TEST_SUITE == 'allure-smoke'
            ? 'test-results/reporter-tests/allure-smoke'
            : "test-results/jenkins/${marketLower}-${suiteFolder}"

          env.JENKINS_SUITE_LABEL = suiteLabel
          env.JENKINS_ARTIFACT_DIR = artifactDir
          env.OFFICIAL_P1_NO_RESULTS = params.TEST_SUITE == 'official-p1' ? '1' : '0'
          env.P1_ARTIFACTS_CURRENT = '0'
          env.OFFICIAL_P1_RESULT_FILE = "${artifactDir}/${params.MARKET == 'MX' ? 'mx-qst-safe-results.json' : 'results.json'}"
          env.MX_JENKINS_ARTIFACT_DIR = artifactDir
          env.MX_QST_ARTIFACT_DIR = artifactDir
          env.PE_QST_ARTIFACT_DIR = artifactDir
          env.CO_QST_ARTIFACT_DIR = artifactDir
          env.CL_QST_ARTIFACT_DIR = artifactDir
          env.PW_VIDEO = params.EVIDENCE_MODE == 'screenshots-trace-video' ? '1' : '0'
          env.TEST_MARKET = params.MARKET
          env.MARKET = params.MARKET
          env.ENVIRONMENT = params.ENVIRONMENT
          env.EXECUTION_MODE = params.EXECUTION_MODE
          env.MX_QST_ENVIRONMENT = params.ENVIRONMENT
          env.PE_QST_ENVIRONMENT = params.ENVIRONMENT
          env.CO_QST_ENVIRONMENT = params.ENVIRONMENT
          env.CL_QST_ENVIRONMENT = params.ENVIRONMENT
          env.CL_QST_STORE = 'BS'
          env.CL_QST_ORDER_CODE = params.CL_ORDER_CODE?.trim() ?: ''
          env.BACKOFFICE_ENV = params.ENVIRONMENT.toLowerCase()
          env.MX_QST_HEADLESS = params.BROWSER_MODE == 'headless' ? '1' : '0'
          env.CL_QST_HEADLESS = params.BROWSER_MODE == 'headless' ? '1' : '0'
          env.MX_QST_TARGET_IDS = params.P1_TARGET_IDS?.trim() ?: ''
          env.PE_QST_TARGET_IDS = params.P1_TARGET_IDS?.trim() ?: ''
          env.CO_QST_TARGET_IDS = params.P1_TARGET_IDS?.trim() ?: ''
          env.CL_QST_TARGET_IDS = params.P1_TARGET_IDS?.trim() ?: ''
          env.PE_STOREFRONT_URL = params.ENVIRONMENT == 'S2' ? 'https://stg2.shop.samsung.com/pe/' : 'https://stg.shop.samsung.com/pe/'
          env.CO_STOREFRONT_URL = params.ENVIRONMENT == 'S2' ? 'https://stg2.shop.samsung.com/co/' : 'https://stg.shop.samsung.com/co/'
          env.CL_STOREFRONT_URL = params.ENVIRONMENT == 'S2' ? 'https://stg2.shop.samsung.com/cl/' : 'https://stg.shop.samsung.com/cl/'

          env.PLAYWRIGHT_BROWSERS_PATH = isUnix()
            ? "${env.HOME}/.cache/ms-playwright"
            : "${env.JENKINS_HOME}\\playwright-browsers"

          currentBuild.displayName = "#${env.BUILD_NUMBER} · ${params.MARKET} · ${params.ENVIRONMENT} · ${suiteLabel}"
          currentBuild.description = "RUNNING | Samsung SMB | ${params.MARKET} ${params.ENVIRONMENT} | ${suiteLabel} | ${params.EXECUTION_MODE} | ${params.BROWSER_MODE}"

          echo '''
============================================================
 SAMSUNG SMB · REGIONAL QUALITY ENGINEERING
============================================================'''
          echo " Market      : ${params.MARKET}"
          echo " Environment : ${params.ENVIRONMENT}"
          echo " Suite       : ${suiteLabel}"
          if (targetedIds) echo " Target IDs  : ${targetedIds.join(', ')}"
          echo " Mode        : ${params.EXECUTION_MODE}"
          echo " Browser     : ${params.BROWSER_MODE}"
          echo " Evidence    : ${params.EVIDENCE_MODE}"
          echo " Reports     : Executive Dashboard · Playwright · Allure"
          echo " Build       : #${env.BUILD_NUMBER}"
          echo '============================================================'
        }
      }
    }

    stage('02 · Checkout') {
      steps {
        checkout scm
        script {
          env.GIT_COMMIT = isUnix()
            ? sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
            : bat(script: '@git rev-parse HEAD', returnStdout: true).trim()
          env.GIT_BRANCH = env.BRANCH_NAME ?: env.GIT_BRANCH ?: "detached@${env.GIT_COMMIT.take(10)}"
          echo " Runtime ref  : ${env.GIT_BRANCH} @ ${env.GIT_COMMIT.take(10)}"
        }
      }
    }

    stage('03 · Validate Request') {
      steps {
        script {
          if (!['MX', 'PE', 'CL', 'CO'].contains(params.MARKET)) error('Unsupported market. Select MX, PE, CL or CO.')
          if (!['S1', 'S2'].contains(params.ENVIRONMENT)) error('Unsupported environment. Select S1 or S2.')
          if (params.MARKET == 'PE' && params.TEST_SUITE != 'official-p1') error('PE phase 1 currently exposes the coverage-aware official-p1 stabilization lane only.')
          if (params.MARKET == 'CO' && params.TEST_SUITE != 'official-p1') error('CO currently exposes the coverage-aware official-p1 lane; EPP remains available from the repository command.')
          if (params.MARKET == 'CL' && params.TEST_SUITE != 'official-p1') error('CL currently exposes the coverage-aware official-p1 lane only.')
          if (params.P1_TARGET_IDS?.trim() && (!['MX', 'PE', 'CL', 'CO'].contains(params.MARKET) || params.TEST_SUITE != 'official-p1')) error('P1_TARGET_IDS is supported only for MX/PE/CL/CO official-p1.')
          if (params.TEST_SUITE == 'official-p1' && params.EXECUTION_MODE != 'authorized-destructive') error("${params.MARKET} official P1 contains payment/order scenarios. Select EXECUTION_MODE=authorized-destructive for the campaign.")
          echo "Validated request: ${params.MARKET} ${params.ENVIRONMENT} · ${params.TEST_SUITE} · ${params.EXECUTION_MODE}"
          if (params.TEST_SUITE == 'official-p1') {
            // Reset before credential installation/auth checks, not only when
            // the runner starts: a rejected session must not publish old PASSes.
            def lane = params.P1_TARGET_IDS?.trim() ? 'qst-targeted' : 'qst'
            def expectedDir = "test-results/jenkins/${params.MARKET.toLowerCase()}-${lane}"
            if (env.JENKINS_ARTIFACT_DIR != expectedDir) error('Refusing cleanup outside the selected Jenkins P1 artifact lane.')
            dir(expectedDir) { deleteDir() }
            if (params.MARKET == 'MX') {
              dir('playwright-report') { deleteDir() }
            }
            env.P1_ARTIFACTS_CURRENT = '1'
          }
        }
      }
    }

    stage('04 · Agent Health') {
      steps {
        script {
          if (isUnix()) {
            sh 'node --version && npm --version && git --version'
            sh 'google-chrome --version || chromium --version || true'
          } else {
            bat '@node --version && npm --version && git --version'
            bat '@where chrome 2>nul || where msedge 2>nul || exit /b 0'
          }
        }
      }
    }

    stage('05 · Dependencies') {
      steps {
        script {
          if (isUnix()) {
            sh 'npm ci'
            sh 'npm run reporting:allure:install'
          } else {
            bat '@npm ci'
            bat '@npm run reporting:allure:install'
            bat '@call npx playwright install chromium'
          }
        }
      }
    }

    stage('06 · Official Coverage Gate') {
      when { expression { return params.TEST_SUITE != 'allure-smoke' } }
      steps {
        script {
          if (isUnix()) {
            sh 'npm run qst:official:gate'
            if (params.MARKET == 'MX') sh 'npm run qst:mx:list'
            else if (params.MARKET == 'PE') sh 'node scripts/run-pe-qst-p1.cjs --list'
            else if (params.MARKET == 'CO') sh 'node scripts/run-co-qst-p1.cjs --list'
            else if (params.MARKET == 'CL') sh 'node scripts/run-cl-qst-p1.cjs --list'
          } else {
            bat '@npm run qst:official:gate'
            if (params.MARKET == 'MX') bat '@npm run qst:mx:list'
            else if (params.MARKET == 'PE') bat '@call node scripts/run-pe-qst-p1.cjs --list'
            else if (params.MARKET == 'CO') bat '@call node scripts/run-co-qst-p1.cjs --list'
            else if (params.MARKET == 'CL') bat '@call node scripts/run-cl-qst-p1.cjs --list'
          }
        }
      }
    }

    stage('07 · Allure Smoke') {
      when { expression { return params.TEST_SUITE == 'allure-smoke' } }
      steps {
        catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
          script {
            if (isUnix()) sh 'npx -y node@22 scripts/run-allure-smoke.cjs'
            else bat '@call npx -y node@22 scripts/run-allure-smoke.cjs'
          }
        }
      }
    }

    stage('07 · Fast Guest · Safe') {
      when { expression { return params.MARKET == 'MX' && params.TEST_SUITE == 'fast-guest' } }
      steps {
        catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
          script {
            env.MX_FAST_ARTIFACT_DIR = env.JENKINS_ARTIFACT_DIR
            env.TEST_SUITE = 'FAST/GUEST'
            env.TEST_STORE = 'BASE_STORE'
            if (isUnix()) authSh 'npx -y node@22 scripts/run-mx-qst-fast-guest.cjs'
            else authBat '@call npx -y node@22 scripts/run-mx-qst-fast-guest.cjs'
          }
        }
      }
    }

    stage('07 · Authenticated · Safe') {
      when { expression { return params.MARKET == 'MX' && params.TEST_SUITE == 'authenticated-safe' } }
      steps {
        script {
          env.MX_AUTH_STATE_CREDENTIAL = params.ENVIRONMENT == 'S2' ? 'samsung-mx-s2-auth-state' : 'samsung-mx-s1-auth-state'
          env.MX_SESSION_CREDENTIAL = params.ENVIRONMENT == 'S2' ? 'samsung-mx-s2-session-storage' : 'samsung-mx-s1-session-storage'
          env.MX_AUTH_SUFFIX = params.ENVIRONMENT.toLowerCase()
          env.TEST_SUITE = 'AUTH/REGISTERED'
          env.TEST_STORE = 'BASE_STORE'
          env.PLAYWRIGHT_HTML_OUTPUT_DIR = "${env.JENKINS_ARTIFACT_DIR}/playwright-report"
          env.PLAYWRIGHT_JSON_OUTPUT_FILE = "${env.JENKINS_ARTIFACT_DIR}/results.json"
          env.ALLURE_RESULTS_DIR = "${env.JENKINS_ARTIFACT_DIR}/allure-results"
          env.SMB_EVIDENCE_DIR = "${env.JENKINS_ARTIFACT_DIR}/evidence"
        }
        catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
          withCredentials([
            file(credentialsId: env.MX_AUTH_STATE_CREDENTIAL, variable: 'MX_AUTH_STATE_SECRET'),
            file(credentialsId: env.MX_SESSION_CREDENTIAL, variable: 'MX_SESSION_STORAGE_SECRET')
          ]) {
            script {
              if (isUnix()) {
                authSh '''
                  set -eu
                  mkdir -p playwright/.auth
                  cp "$MX_AUTH_STATE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-user.json
                  cp "$MX_SESSION_STORAGE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-session-storage.json
                  chmod 600 playwright/.auth/mx-${MX_AUTH_SUFFIX}-user.json playwright/.auth/mx-${MX_AUTH_SUFFIX}-session-storage.json || true
                  EXTRA=""
                  if [ "${BROWSER_MODE}" = "headed" ]; then EXTRA="--headed"; fi
                  npx playwright test tests/markets/mx/qst/base-store/authenticated-safe.spec.js --project=chromium --workers=1 --retries=0 --output "$JENKINS_ARTIFACT_DIR/playwright" $EXTRA
                '''
              } else {
                authBat '''@echo off
                  if not exist playwright\\.auth mkdir playwright\\.auth
                  copy /Y "%MX_AUTH_STATE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-user.json" >nul || exit /b 2
                  copy /Y "%MX_SESSION_STORAGE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-session-storage.json" >nul || exit /b 2
                  if /I "%BROWSER_MODE%"=="headed" (
                    call npx playwright test tests/markets/mx/qst/base-store/authenticated-safe.spec.js --project=chromium --workers=1 --retries=0 --output "%JENKINS_ARTIFACT_DIR%\\playwright" --headed
                  ) else (
                    call npx playwright test tests/markets/mx/qst/base-store/authenticated-safe.spec.js --project=chromium --workers=1 --retries=0 --output "%JENKINS_ARTIFACT_DIR%\\playwright"
                  )
                '''
              }
            }
          }
        }
      }
    }

    stage('07 · BackOffice · Safe') {
      when { expression { return params.MARKET == 'MX' && params.TEST_SUITE == 'backoffice-safe' } }
      steps {
        script {
          env.TEST_SUITE = 'BACKOFFICE/SAFE'
          env.TEST_STORE = 'BACKOFFICE'
          env.PLAYWRIGHT_HTML_OUTPUT_DIR = "${env.JENKINS_ARTIFACT_DIR}/playwright-report"
          env.PLAYWRIGHT_JSON_OUTPUT_FILE = "${env.JENKINS_ARTIFACT_DIR}/results.json"
          env.ALLURE_RESULTS_DIR = "${env.JENKINS_ARTIFACT_DIR}/allure-results"
          env.SMB_EVIDENCE_DIR = "${env.JENKINS_ARTIFACT_DIR}/evidence"
        }
        catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
          script {
            if (params.ENVIRONMENT == 'S2') {
              withCredentials([
                file(credentialsId: 'samsung-mx-s2-backoffice-admin', variable: 'MX_BACKOFFICE_ADMIN_SECRET')
              ]) {
                if (isUnix()) {
                  authSh '''
                    set -eu
                    mkdir -p playwright/.auth
                    cp "$MX_BACKOFFICE_ADMIN_SECRET" playwright/.auth/backoffice-admin-s2.json
                    chmod 600 playwright/.auth/backoffice-admin-s2.json || true
                    npx playwright test tests/markets/shared/qst/backoffice --project=chromium --workers=1 --retries=0 --grep-invert @destructive --output "$JENKINS_ARTIFACT_DIR/playwright"
                  '''
                } else {
                  authBat '''@echo off
                    if not exist playwright\\.auth mkdir playwright\\.auth
                    copy /Y "%MX_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-s2.json" >nul || exit /b 2
                    call npx playwright test tests/markets/shared/qst/backoffice --project=chromium --workers=1 --retries=0 --grep-invert @destructive --output "%JENKINS_ARTIFACT_DIR%\\playwright"
                  '''
                }
              }
            } else {
              if (isUnix()) authSh 'npx playwright test tests/markets/shared/qst/backoffice --project=chromium --workers=1 --retries=0 --grep-invert @destructive --output "$JENKINS_ARTIFACT_DIR/playwright"'
              else authBat '@call npx playwright test tests/markets/shared/qst/backoffice --project=chromium --workers=1 --retries=0 --grep-invert @destructive --output "%JENKINS_ARTIFACT_DIR%\\playwright"'
            }
          }
        }
      }
    }

    stage('07 · PreQA2 CDP Preflight') {
      when { expression {
        if (params.ENVIRONMENT != 'S2' || params.TEST_SUITE != 'official-p1') return false
        if (params.MARKET == 'MX') return true
        // CO navigation and refrigerator facets both use the dedicated WMC browser.
        return params.MARKET == 'CO' && (!params.P1_TARGET_IDS?.trim() ||
          params.P1_TARGET_IDS.tokenize(',; \t\r\n').any { it in ['SAM-24875', 'SAM-24879'] })
      } }
      environment {
        PREQA2_MARKET = "${params.MARKET}"
      }
      steps {
        script {
          def preflightStatus = isUnix()
            ? sh(script: 'node scripts/preqa2-cdp-preflight.cjs', returnStatus: true)
            : bat(script: '@node scripts/preqa2-cdp-preflight.cjs', returnStatus: true)
          if (preflightStatus != 0) {
            env.PREQA2_PREFLIGHT_FAILED = '1'
            error('PREQA2 PREFLIGHT FAILURE: Official P1 was not started. Restore WMC -> Samsung Employees -> AD SSO Login -> QA / PreQA2 on the Chrome CDP endpoint, then rerun.')
          }
        }
      }
    }

    stage('08 · Official P1') {
      when { expression { return params.TEST_SUITE == 'official-p1' } }
      steps {
        script {
          env.TEST_SUITE = 'P1/QST'
          env.TEST_STORE = 'BASE_STORE'
        }
        catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
          script {
            if (params.MARKET == 'CL') {
              env.ALLOW_PAYMENT_SUBMIT = params.EXECUTION_MODE == 'authorized-destructive' ? '1' : '0'
              env.ALLOW_ORDER_SUBMIT = params.ENVIRONMENT == 'S2' && params.EXECUTION_MODE == 'authorized-destructive' ? '1' : '0'
              env.ALLOW_PROFILE_WRITE = params.EXECUTION_MODE == 'authorized-destructive' ? '1' : '0'
              env.CL_SESSION_BUNDLE_CREDENTIAL = "samsung-cl-${params.ENVIRONMENT.toLowerCase()}-session-bundle"
              env.CL_BACKOFFICE_ADMIN_CREDENTIAL = params.ENVIRONMENT == 'S1' ? 'samsung-mx-s1-backoffice-admin' : 'samsung-mx-s2-backoffice-admin'
              def clCredentials = [
                usernamePassword(credentialsId: 'samsung-storefront-primary-user', usernameVariable: 'SAMSUNG_ACCOUNT_EMAIL', passwordVariable: 'SAMSUNG_ACCOUNT_PASSWORD'),
                file(credentialsId: env.CL_SESSION_BUNDLE_CREDENTIAL, variable: 'CL_SESSION_BUNDLE'),
                file(credentialsId: env.CL_BACKOFFICE_ADMIN_CREDENTIAL, variable: 'CL_BACKOFFICE_ADMIN_SECRET'),
                file(credentialsId: 'samsung-cl-test-card', variable: 'CL_TEST_CARD_SECRET')
              ]
              withCredentials(clCredentials) {
                if (isUnix()) {
                  authSh '''
                    set -eu
                    npm run auth:install:cl
                    mkdir -p playwright/.auth
                    cp "$CL_BACKOFFICE_ADMIN_SECRET" "playwright/.auth/backoffice-admin-${BACKOFFICE_ENV}.json"
                    cp "$CL_TEST_CARD_SECRET" playwright/.auth/cl-test-card.json
                    chmod 600 playwright/.auth/*.json || true
                    CI=1 node scripts/verify-jenkins-storefront-auth.cjs cl
                    npx -y node@22 scripts/run-cl-qst-p1.cjs
                  '''
                } else {
                  authBat '''@echo off
                    call npm run auth:install:cl || exit /b 2
                    if not exist playwright\\.auth mkdir playwright\\.auth
                    copy /Y "%CL_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-%BACKOFFICE_ENV%.json" >nul || exit /b 2
                    copy /Y "%CL_TEST_CARD_SECRET%" "playwright\\.auth\\cl-test-card.json" >nul || exit /b 2
                    set CI=1
                    call node scripts/verify-jenkins-storefront-auth.cjs cl || exit /b 20
                    call npx -y node@22 scripts/run-cl-qst-p1.cjs
                  '''
                }
              }
            } else if (params.MARKET == 'CO') {
              env.CO_BACKOFFICE_ADMIN_CREDENTIAL = params.ENVIRONMENT == 'S1' ? 'samsung-mx-s1-backoffice-admin' : 'samsung-mx-s2-backoffice-admin'
              env.CO_SESSION_BUNDLE_CREDENTIAL = "samsung-co-${params.ENVIRONMENT.toLowerCase()}-session-bundle"
              env.CO_TEST_CARD_CREDENTIAL = params.ENVIRONMENT == 'S1' ? 'samsung-co-s1-test-card' : 'samsung-mx-test-card'
              env.CO_TEST_CARD_RUNTIME_FILE = params.ENVIRONMENT == 'S1' ? 'co-s1-test-card.json' : 'mx-test-card.json'
              def coCredentials = [
                file(credentialsId: env.CO_SESSION_BUNDLE_CREDENTIAL, variable: 'CO_SESSION_BUNDLE'),
                file(credentialsId: env.CO_BACKOFFICE_ADMIN_CREDENTIAL, variable: 'CO_BACKOFFICE_ADMIN_SECRET'),
                file(credentialsId: env.CO_TEST_CARD_CREDENTIAL, variable: 'CO_TEST_CARD_SECRET')
              ]
              withCredentials(coCredentials) {
                if (isUnix()) {
                  authSh '''
                    set -eu
                    npm run auth:install:co
                    mkdir -p playwright/.auth
                    cp "$CO_BACKOFFICE_ADMIN_SECRET" playwright/.auth/backoffice-admin-${BACKOFFICE_ENV}.json
                    cp "$CO_TEST_CARD_SECRET" "playwright/.auth/${CO_TEST_CARD_RUNTIME_FILE}"
                    chmod 600 playwright/.auth/*.json || true
                    CI=1 node scripts/verify-jenkins-storefront-auth.cjs co
                    npx -y node@22 scripts/run-co-qst-p1.cjs
                  '''
                } else {
                  authBat '''@echo off
                    call npm run auth:install:co || exit /b 2
                    if not exist playwright\\.auth mkdir playwright\\.auth
                    copy /Y "%CO_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-%BACKOFFICE_ENV%.json" >nul || exit /b 2
                    copy /Y "%CO_TEST_CARD_SECRET%" "playwright\\.auth\\%CO_TEST_CARD_RUNTIME_FILE%" >nul || exit /b 2
                    set CI=1
                    call node scripts/verify-jenkins-storefront-auth.cjs co || exit /b 20
                    call npx -y node@22 scripts/run-co-qst-p1.cjs
                  '''
                }
              }
            } else if (params.MARKET == 'PE') {
              env.ALLOW_ORDER_SUBMIT = params.ENVIRONMENT == 'S2' && params.EXECUTION_MODE == 'authorized-destructive' ? '1' : '0'
              env.PE_SESSION_BUNDLE_CREDENTIAL = "samsung-pe-${params.ENVIRONMENT.toLowerCase()}-session-bundle"
              env.PE_BACKOFFICE_ADMIN_CREDENTIAL = params.ENVIRONMENT == 'S1' ? 'samsung-mx-s1-backoffice-admin' : 'samsung-mx-s2-backoffice-admin'
              def peCredentials = [
                file(credentialsId: env.PE_SESSION_BUNDLE_CREDENTIAL, variable: 'PE_SESSION_BUNDLE'),
                file(credentialsId: env.PE_BACKOFFICE_ADMIN_CREDENTIAL, variable: 'PE_BACKOFFICE_ADMIN_SECRET')
              ]
              withCredentials(peCredentials) {
                if (isUnix()) {
                  authSh '''
                    set -eu
                    npm run auth:install:pe
                    mkdir -p playwright/.auth
                    cp "$PE_BACKOFFICE_ADMIN_SECRET" playwright/.auth/backoffice-admin-${BACKOFFICE_ENV}.json
                    chmod 600 playwright/.auth/*.json || true
                    CI=1 node scripts/verify-jenkins-storefront-auth.cjs pe
                    npx -y node@22 scripts/run-pe-qst-p1.cjs
                  '''
                } else {
                  authBat '''@echo off
                    call npm run auth:install:pe || exit /b 2
                    if not exist playwright\\.auth mkdir playwright\\.auth
                    copy /Y "%PE_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-%BACKOFFICE_ENV%.json" >nul || exit /b 2
                    set CI=1
                    call node scripts/verify-jenkins-storefront-auth.cjs pe || exit /b 20
                    call npx -y node@22 scripts/run-pe-qst-p1.cjs
                  '''
                }
              }
            } else {
              env.MX_BACKOFFICE_ADMIN_CREDENTIAL = params.ENVIRONMENT == 'S1' ? 'samsung-mx-s1-backoffice-admin' : 'samsung-mx-s2-backoffice-admin'
              env.MX_AUTH_STATE_CREDENTIAL = params.ENVIRONMENT == 'S2' ? 'samsung-mx-s2-auth-state' : 'samsung-mx-s1-auth-state'
              env.MX_SESSION_CREDENTIAL = params.ENVIRONMENT == 'S2' ? 'samsung-mx-s2-session-storage' : 'samsung-mx-s1-session-storage'
              env.MX_AUTH_SUFFIX = params.ENVIRONMENT.toLowerCase()

              if (params.ENVIRONMENT == 'S1' && params.AUTH_SOURCE == 'session-bundle') {
                withCredentials([
                  file(credentialsId: 'samsung-mx-s1-session-bundle', variable: 'MX_SESSION_BUNDLE_SECRET'),
                  file(credentialsId: 'samsung-mx-test-card', variable: 'MX_TEST_CARD_SECRET'),
                  file(credentialsId: env.MX_BACKOFFICE_ADMIN_CREDENTIAL, variable: 'MX_BACKOFFICE_ADMIN_SECRET')
                ]) {
                  if (isUnix()) {
                    authSh '''
                      set -eu
                      mkdir -p playwright/.auth
                      cp "$MX_SESSION_BUNDLE_SECRET" /tmp/samsung-mx-session-bundle.json
                      chmod 600 /tmp/samsung-mx-session-bundle.json || true
                      MX_SESSION_BUNDLE=/tmp/samsung-mx-session-bundle.json node scripts/auth-install-mx-package.cjs
                      cp "$MX_TEST_CARD_SECRET" playwright/.auth/mx-test-card.json
                      cp "$MX_BACKOFFICE_ADMIN_SECRET" "playwright/.auth/backoffice-admin-${BACKOFFICE_ENV}.json"
                      chmod 600 playwright/.auth/*.json || true
                      CI=1 npm run auth:doctor:mx
                      CI=1 MX_AUTH_SLOT=second npm run auth:doctor:mx
                      rm -f /tmp/samsung-mx-session-bundle.json
                      npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  } else {
                    authBat '''@echo off
                      if not exist playwright\\.auth mkdir playwright\\.auth
                      copy /Y "%MX_SESSION_BUNDLE_SECRET%" "%TEMP%\\samsung-mx-session-bundle.json" >nul || exit /b 2
                      set "MX_SESSION_BUNDLE=%TEMP%\\samsung-mx-session-bundle.json"
                      call node scripts/auth-install-mx-package.cjs || exit /b 20
                      copy /Y "%MX_TEST_CARD_SECRET%" "playwright\\.auth\\mx-test-card.json" >nul || exit /b 2
                      copy /Y "%MX_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-%BACKOFFICE_ENV%.json" >nul || exit /b 2
                      set CI=1
                      call npm run auth:doctor:mx || exit /b 20
                      set MX_AUTH_SLOT=second
                      call npm run auth:doctor:mx || exit /b 20
                      set MX_AUTH_SLOT=
                      del /Q "%TEMP%\\samsung-mx-session-bundle.json" 2>nul
                      call npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  }
                }
              } else if (params.ENVIRONMENT == 'S2' && params.AUTH_SOURCE == 'session-bundle') {
                // Match run-mx-qst-safe: full P1 and logout require both accounts.
                def mxTargets = (env.MX_QST_TARGET_IDS ?: '').toUpperCase().split(/[\\s,;]+/).findAll { it }
                env.MX_VERIFY_SECOND = (!mxTargets || mxTargets.contains('SAM-24986')) ? '1' : '0'
                withCredentials([
                  file(credentialsId: 'samsung-mx-s2-session-bundle', variable: 'MX_SESSION_BUNDLE_SECRET'),
                  file(credentialsId: 'samsung-mx-test-card', variable: 'MX_TEST_CARD_SECRET'),
                  file(credentialsId: env.MX_BACKOFFICE_ADMIN_CREDENTIAL, variable: 'MX_BACKOFFICE_ADMIN_SECRET')
                ]) {
                  if (isUnix()) {
                    authSh '''
                      set -eu
                      mkdir -p playwright/.auth
                      cp "$MX_SESSION_BUNDLE_SECRET" /tmp/samsung-mx-session-bundle.json
                      chmod 600 /tmp/samsung-mx-session-bundle.json || true
                      MX_SESSION_BUNDLE=/tmp/samsung-mx-session-bundle.json node scripts/auth-install-mx-package.cjs
                      cp "$MX_TEST_CARD_SECRET" playwright/.auth/mx-test-card.json
                      cp "$MX_BACKOFFICE_ADMIN_SECRET" playwright/.auth/backoffice-admin-${BACKOFFICE_ENV}.json
                      chmod 600 playwright/.auth/*.json || true
                      CI=1 npm run auth:doctor:mx
                      if [ "$MX_VERIFY_SECOND" = "1" ]; then
                        CI=1 MX_AUTH_SLOT=second npm run auth:doctor:mx
                      fi
                      rm -f /tmp/samsung-mx-session-bundle.json
                      npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  } else {
                    authBat '''@echo off
                      if not exist playwright\\.auth mkdir playwright\\.auth
                      copy /Y "%MX_SESSION_BUNDLE_SECRET%" "%TEMP%\\samsung-mx-session-bundle.json" >nul || exit /b 2
                      set "MX_SESSION_BUNDLE=%TEMP%\\samsung-mx-session-bundle.json"
                      call node scripts/auth-install-mx-package.cjs || exit /b 20
                      copy /Y "%MX_TEST_CARD_SECRET%" "playwright\\.auth\\mx-test-card.json" >nul || exit /b 2
                      copy /Y "%MX_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-%BACKOFFICE_ENV%.json" >nul || exit /b 2
                      set CI=1
                      call npm run auth:doctor:mx || exit /b 20
                      if "%MX_VERIFY_SECOND%"=="1" (
                        set MX_AUTH_SLOT=second
                        call npm run auth:doctor:mx || exit /b 20
                        set MX_AUTH_SLOT=
                      )
                      del /Q "%TEMP%\\samsung-mx-session-bundle.json" 2>nul
                      call npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  }
                }
              } else if (params.ENVIRONMENT == 'S2') {
                withCredentials([
                  file(credentialsId: env.MX_AUTH_STATE_CREDENTIAL, variable: 'MX_AUTH_STATE_SECRET'),
                  file(credentialsId: env.MX_SESSION_CREDENTIAL, variable: 'MX_SESSION_STORAGE_SECRET'),
                  file(credentialsId: 'samsung-mx-s2-second-auth-state', variable: 'MX_SECOND_AUTH_STATE_SECRET'),
                  file(credentialsId: 'samsung-mx-s2-second-session-storage', variable: 'MX_SECOND_SESSION_STORAGE_SECRET'),
                  file(credentialsId: 'samsung-mx-test-card', variable: 'MX_TEST_CARD_SECRET'),
                  file(credentialsId: env.MX_BACKOFFICE_ADMIN_CREDENTIAL, variable: 'MX_BACKOFFICE_ADMIN_SECRET')
                ]) {
                  if (isUnix()) {
                    authSh '''
                      set -eu
                      mkdir -p playwright/.auth
                      cp "$MX_AUTH_STATE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-user.json
                      cp "$MX_SESSION_STORAGE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-session-storage.json
                      cp "$MX_SECOND_AUTH_STATE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-second-user.json
                      cp "$MX_SECOND_SESSION_STORAGE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-second-session-storage.json
                      cp "$MX_TEST_CARD_SECRET" playwright/.auth/mx-test-card.json
                      cp "$MX_BACKOFFICE_ADMIN_SECRET" playwright/.auth/backoffice-admin-${BACKOFFICE_ENV}.json
                      chmod 600 playwright/.auth/*.json || true
                      npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  } else {
                    authBat '''@echo off
                      if not exist playwright\\.auth mkdir playwright\\.auth
                      copy /Y "%MX_AUTH_STATE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-user.json" >nul || exit /b 2
                      copy /Y "%MX_SESSION_STORAGE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-session-storage.json" >nul || exit /b 2
                      copy /Y "%MX_SECOND_AUTH_STATE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-second-user.json" >nul || exit /b 2
                      copy /Y "%MX_SECOND_SESSION_STORAGE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-second-session-storage.json" >nul || exit /b 2
                      copy /Y "%MX_TEST_CARD_SECRET%" "playwright\\.auth\\mx-test-card.json" >nul || exit /b 2
                      copy /Y "%MX_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-%BACKOFFICE_ENV%.json" >nul || exit /b 2
                      call npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  }
                }
              } else {
                withCredentials([
                  file(credentialsId: env.MX_AUTH_STATE_CREDENTIAL, variable: 'MX_AUTH_STATE_SECRET'),
                  file(credentialsId: env.MX_SESSION_CREDENTIAL, variable: 'MX_SESSION_STORAGE_SECRET'),
                  file(credentialsId: 'samsung-mx-test-card', variable: 'MX_TEST_CARD_SECRET'),
                  file(credentialsId: env.MX_BACKOFFICE_ADMIN_CREDENTIAL, variable: 'MX_BACKOFFICE_ADMIN_SECRET')
                ]) {
                  if (isUnix()) {
                    authSh '''
                      set -eu
                      mkdir -p playwright/.auth
                      cp "$MX_AUTH_STATE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-user.json
                      cp "$MX_SESSION_STORAGE_SECRET" playwright/.auth/mx-${MX_AUTH_SUFFIX}-session-storage.json
                      cp "$MX_TEST_CARD_SECRET" playwright/.auth/mx-test-card.json
                      cp "$MX_BACKOFFICE_ADMIN_SECRET" "playwright/.auth/backoffice-admin-${BACKOFFICE_ENV}.json"
                      chmod 600 playwright/.auth/*.json || true
                      npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  } else {
                    authBat '''@echo off
                      if not exist playwright\\.auth mkdir playwright\\.auth
                      copy /Y "%MX_AUTH_STATE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-user.json" >nul || exit /b 2
                      copy /Y "%MX_SESSION_STORAGE_SECRET%" "playwright\\.auth\\mx-%MX_AUTH_SUFFIX%-session-storage.json" >nul || exit /b 2
                      copy /Y "%MX_TEST_CARD_SECRET%" "playwright\\.auth\\mx-test-card.json" >nul || exit /b 2
                      copy /Y "%MX_BACKOFFICE_ADMIN_SECRET%" "playwright\\.auth\\backoffice-admin-%BACKOFFICE_ENV%.json" >nul || exit /b 2
                      call npx -y node@22 scripts/run-mx-qst-safe.cjs
                    '''
                  }
                }
              }
            }
          }
        }
      }
    }

    stage('09 · Finalize Reports') {
      when { expression { return params.TEST_SUITE != 'allure-smoke' } }
      steps {
        script {
          if (params.TEST_SUITE == 'official-p1') {
            if (!fileExists(env.OFFICIAL_P1_RESULT_FILE)) {
              currentBuild.result = 'FAILURE'
              echo 'NO COMPLETED CURRENT REPORT: execution may not have started or may have been interrupted. Previous reports will not be published.'
              return
            }
            env.OFFICIAL_P1_NO_RESULTS = '0'
          }
          def resultsPath = "${env.JENKINS_ARTIFACT_DIR}/allure-results"
          if (params.MARKET == 'MX' && ['official-p1', 'fast-guest'].contains(params.TEST_SUITE)) {
            env.ALLURE_REPORT_NAME = "Samsung ${params.MARKET} ${params.ENVIRONMENT} ${env.JENKINS_SUITE_LABEL} - Allure"
            if (isUnix()) sh 'npx -y node@22 scripts/finalize-allure-mx-qst.cjs || true'
            else bat '@call npx -y node@22 scripts/finalize-allure-mx-qst.cjs || exit /b 0'
          } else {
            if (isUnix()) sh 'npx -y node@22 scripts/finalize-jenkins-suite.cjs || true'
            else bat '@call npx -y node@22 scripts/finalize-jenkins-suite.cjs || exit /b 0'
          }
          env.NATIVE_ALLURE_PUBLISHED = '0'
          echo "Allure HTML generated with repository-pinned tooling from ${resultsPath}."
        }
      }
    }

    stage('10 · Quality Summary') {
      steps {
        script {
          def suiteLabel = env.JENKINS_SUITE_LABEL ?: params.TEST_SUITE.toUpperCase()
          echo '============================================================'
          echo ' SAMSUNG SMB · REGIONAL QUALITY SUMMARY'
          echo '============================================================'
          echo " RESULT       : ${currentBuild.currentResult}"
          echo " MARKET       : ${params.MARKET}"
          echo " ENVIRONMENT  : ${params.ENVIRONMENT}"
          echo " SUITE        : ${suiteLabel}"
          echo " BUILD        : #${env.BUILD_NUMBER}"
          echo(env.OFFICIAL_P1_NO_RESULTS == '1'
            ? ' REPORTS      : Not published - no current runtime results'
            : ' REPORTS      : Executive Dashboard · Playwright · Allure')
          echo '============================================================'
        }
      }
    }
  }

  post {
    always {
      script {
        if (isUnix()) sh 'rm -rf playwright/.auth || true'
        else bat '@if exist playwright\\.auth rmdir /S /Q playwright\\.auth'
      }

      script {
        if (env.PREQA2_PREFLIGHT_FAILED == '1') {
          echo 'PREQA2 PREFLIGHT FAILURE: no Official P1 runtime/report artifacts published because no TCs were executed.'
        } else if (env.OFFICIAL_P1_NO_RESULTS == '1') {
          // An aborted worker may have real per-TC traces/errors even though
          // the final JSON reporter never ran. Preserve only this run folder.
          if (env.P1_ARTIFACTS_CURRENT == '1') {
            archiveArtifacts artifacts: "${env.JENKINS_ARTIFACT_DIR}/playwright/**/*", allowEmptyArchive: true, fingerprint: true
          }
          echo 'NO COMPLETED CURRENT REPORT: partial current traces/errors archived when present; no previous dashboard or completed TC summary is published.'
        } else {
          archiveArtifacts artifacts: 'test-results/**/*, playwright-report/**/*', allowEmptyArchive: true, fingerprint: true
          if (params.TEST_SUITE == 'allure-smoke') {
            publishHTML(target: [
              allowMissing: true, alwaysLinkToLastBuild: true, keepAll: true,
              reportDir: 'test-results/reporter-tests/allure-smoke/allure-report',
              reportFiles: 'index.html',
              reportName: 'Samsung Reporting · Allure Smoke'
            ])
          } else {
            publishHTML(target: [
              allowMissing: true, alwaysLinkToLastBuild: true, keepAll: true,
              reportDir: "${env.JENKINS_ARTIFACT_DIR}/executive",
              reportFiles: 'index.html',
              reportName: "01 · Samsung ${params.MARKET} ${params.ENVIRONMENT} ${env.JENKINS_SUITE_LABEL} · Executive Dashboard"
            ])
            publishHTML(target: [
              allowMissing: true, alwaysLinkToLastBuild: true, keepAll: true,
              reportDir: params.MARKET == 'MX' && params.TEST_SUITE == 'official-p1' ? 'playwright-report' : "${env.JENKINS_ARTIFACT_DIR}/playwright-report",
              reportFiles: 'index.html',
              reportName: "02 · Samsung ${params.MARKET} ${params.ENVIRONMENT} ${env.JENKINS_SUITE_LABEL} · Playwright"
            ])
            if (env.NATIVE_ALLURE_PUBLISHED != '1') {
              publishHTML(target: [
                allowMissing: true, alwaysLinkToLastBuild: true, keepAll: true,
                reportDir: "${env.JENKINS_ARTIFACT_DIR}/allure-report",
                reportFiles: 'index.html',
                reportName: "03 · Samsung ${params.MARKET} ${params.ENVIRONMENT} ${env.JENKINS_SUITE_LABEL} · Allure HTML"
              ])
            }
          }
        }
      }
    }

    success {
      script {
        def suiteLabel = env.JENKINS_SUITE_LABEL ?: params.TEST_SUITE.toUpperCase()
        currentBuild.displayName = "#${env.BUILD_NUMBER} · ${params.MARKET} · ${params.ENVIRONMENT} · ${suiteLabel} · PASS"
        currentBuild.description = "PASS | Samsung SMB | ${params.MARKET} ${params.ENVIRONMENT} | ${suiteLabel} | ${params.EXECUTION_MODE} | ${params.BROWSER_MODE}"
        echo 'PASS · Samsung SMB automation build completed successfully.'
      }
    }

    unsuccessful {
      script {
        def suiteLabel = env.JENKINS_SUITE_LABEL ?: params.TEST_SUITE.toUpperCase()
        if (env.PREQA2_PREFLIGHT_FAILED == '1') {
          currentBuild.displayName = "#${env.BUILD_NUMBER} · ${params.MARKET} · ${params.ENVIRONMENT} · ${suiteLabel} · PREQA2 PREFLIGHT FAILURE"
          currentBuild.description = 'PREQA2 PREFLIGHT FAILURE | Official P1 not started; restore WMC/PreQA2 CDP session.'
          echo 'PREQA2 PREFLIGHT FAILURE · Official P1 did not run. No test result was produced.'
        } else if (env.OFFICIAL_P1_NO_RESULTS == '1') {
          currentBuild.displayName = "#${env.BUILD_NUMBER} · ${params.MARKET} · ${params.ENVIRONMENT} · ${suiteLabel} · NO CURRENT RESULTS"
          currentBuild.description = "${currentBuild.currentResult} | No current P1 results: check authentication/preflight or runner startup. Previous reports were not published."
          echo 'NO CURRENT RESULTS · No completed result file. Inspect partial current artifacts and console: the run may have stopped before execution or been interrupted after executing TCs.'
        } else {
          currentBuild.displayName = "#${env.BUILD_NUMBER} · ${params.MARKET} · ${params.ENVIRONMENT} · ${suiteLabel} · ${currentBuild.currentResult}"
          currentBuild.description = "${currentBuild.currentResult} | Samsung SMB | ${params.MARKET} ${params.ENVIRONMENT} | ${suiteLabel} | Review Executive Dashboard / Playwright / Allure"
          echo "${currentBuild.currentResult} · Samsung SMB automation build did not complete successfully. Review the Executive Dashboard and archived Playwright/Allure evidence."
        }
      }
    }
  }
}

param([ValidateSet('frontend', 'backend', 'database')][string]$Service = 'frontend')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $projectRoot
New-Item -ItemType Directory -Force '.runtime' | Out-Null
switch ($Service) {
    'frontend' {
        if (!(Test-Path 'node_modules/vite/bin/vite.js')) { throw 'Run npm ci first.' }
        & node node_modules/vite/bin/vite.js --config web/vite.config.ts
    }
    'backend' {
        # Set JAVA_HOME explicitly to use another installed JDK 21 or newer.
        $ideaJava = 'D:\Program Files\JetBrains\IntelliJ IDEA 2024.2.1\jbr'
        if (!$env:JAVA_HOME -and (Test-Path "$ideaJava/bin/javac.exe")) { $env:JAVA_HOME = $ideaJava }
        if (!$env:JAVA_HOME -or !(Test-Path "$env:JAVA_HOME/bin/javac.exe")) { throw 'Set JAVA_HOME to a JDK 21 installation.' }
        $env:PATH = "$env:JAVA_HOME/bin;$env:PATH"
        if (!$env:DB_URL) { $env:DB_URL = 'jdbc:mysql://127.0.0.1:13306/shijian?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai' }
        & mvn -f server/pom.xml spring-boot:run
    }
    'database' {
        $mysql = (Get-Command mysqld -ErrorAction Stop).Source
        $mysqlBase = Split-Path (Split-Path $mysql -Parent) -Parent
        $dataDir = Join-Path $projectRoot '.runtime/mysql-data'
        if (!(Test-Path (Join-Path $dataDir 'mysql'))) { throw 'Initialize a private MySQL data directory first; see docs/COURSE_PROJECT_GUIDE.md.' }
        & $mysql --no-defaults "--basedir=$mysqlBase" "--datadir=$dataDir" --port=13306 --bind-address=127.0.0.1 --mysqlx=OFF --console
    }
}
if ($LASTEXITCODE -ne 0) { throw "$Service exited with code $LASTEXITCODE" }


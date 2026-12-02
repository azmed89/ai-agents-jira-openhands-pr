$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envFile = Join-Path $repoRoot '.env'
$canvasName = 'route1-agent-canvas'
$defaultRepository = 'azmed89/ai-agents-jira-openhands-pr'
$secretPointer = [IntPtr]::Zero
$plainToken = $null

function Protect-EnvFile([string]$Path) {
    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $userGrant = '*{0}:(F)' -f $sid
    & icacls.exe $Path '/inheritance:r' '/grant:r' $userGrant '*S-1-5-18:(F)' '*S-1-5-32-544:(F)' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restrict access to the root .env file.' }
}

function Ensure-DockerVolume([string]$Name) {
    docker volume inspect $Name *> $null
    if ($LASTEXITCODE -eq 0) { return }

    docker volume create $Name *> $null
    if ($LASTEXITCODE -ne 0) { throw "Could not create Docker volume $Name." }
}

try {
    if (-not (Test-Path -LiteralPath $envFile)) {
        $repository = Read-Host "GitHub repository in owner/repo format [$defaultRepository]"
        if ([string]::IsNullOrWhiteSpace($repository)) { $repository = $defaultRepository }
        if ($repository -notmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') {
            throw 'Repository must use owner/repo format, for example azmed89/ai-agents-jira-openhands-pr.'
        }

        $secureToken = Read-Host "Fine-grained GitHub token with Contents and Pull requests write access to $repository" -AsSecureString
        $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
        $plainToken = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer).Trim()
        if ($plainToken -notmatch '^github_pat_[A-Za-z0-9_]+$') {
            throw 'Enter a fine-grained GitHub token beginning with github_pat_. The token was not saved.'
        }

        $contents = "GITHUB_REPOSITORY=$repository`nGH_TOKEN=$plainToken`n"
        $encoding = [System.Text.UTF8Encoding]::new($false)
        [System.IO.File]::WriteAllText($envFile, $contents, $encoding)
        Protect-EnvFile $envFile
        $contents = $null
    } else {
        Protect-EnvFile $envFile
    }

    $configText = [System.IO.File]::ReadAllText($envFile)
    if ($configText -notmatch '(?m)^GITHUB_REPOSITORY=[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\s*$') {
        throw 'Root .env must contain GITHUB_REPOSITORY=owner/repo. Edit it and rerun this setup script.'
    }
    if ($configText -notmatch '(?m)^GH_TOKEN=github_pat_[A-Za-z0-9_]+\s*$') {
        throw 'Root .env must contain a fine-grained GH_TOKEN. Edit it and rerun this setup script.'
    }
    $configText = $null

    docker info --format '{{.ServerVersion}}' *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is not reachable. Start its Linux engine and run this script again.' }

    Ensure-DockerVolume 'n8n_n8n_data'
    Ensure-DockerVolume 'route1-openhands-data'

    $existingCanvas = docker ps -a --filter "name=^/$canvasName$" --format '{{.Names}}'
    if ($LASTEXITCODE -ne 0) { throw 'Could not query Docker containers.' }
    if ($existingCanvas -eq $canvasName) {
        $labelsJson = docker inspect --format '{{json .Config.Labels}}' $canvasName
        if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the existing Canvas container.' }
        $labels = $labelsJson | ConvertFrom-Json
        if ($labels.'devops-agent-route' -eq 'openhands-step1') {
            docker stop $canvasName *> $null
            if ($LASTEXITCODE -ne 0) { throw 'Could not stop the old standalone Canvas container.' }
        } elseif (
            $labels.'devops-agent-route' -eq 'openhands-compose' -and
            $labels.'com.docker.compose.project' -eq 'n8n' -and
            $labels.'com.docker.compose.service' -eq 'openhands'
        ) {
            # Existing container belongs to this Compose project; Compose will reconcile it.
        } else {
            throw "Container $canvasName is not the known Route 1 container. Inspect it before continuing."
        }
    }

    Push-Location $repoRoot
    try {
        docker compose up -d
        if ($LASTEXITCODE -ne 0) { throw 'The n8n + OpenHands Compose stack failed to start.' }
        docker compose ps
    } finally {
        Pop-Location
    }

    Write-Output 'Stack started: n8n http://localhost:5678; OpenHands http://localhost:8000/canvas/'
    Write-Output 'For later starts, run docker compose up -d from the repository root.'
} finally {
    if ($secretPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
    }
    $plainToken = $null
}

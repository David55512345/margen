# ---------------------------------------------------------------------------
# Abre Margen en el navegador. Reutiliza el servidor de desarrollo si
# ya esta escuchando y, si no, lo arranca en una ventana minimizada y espera a
# que responda antes de abrir la pestana.
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'Stop'

$proyecto = Split-Path -Parent $PSScriptRoot
$puerto = 5178
$url = "http://localhost:$puerto"

function Test-Puerto {
  param([int]$Puerto)
  # Vite escucha en el loopback IPv6, asi que se prueba cada familia con su
  # propio socket: un TcpClient IPv4 no puede conectar a ::1.
  $destinos = @(
    @{ Direccion = '::1'; Familia = [Net.Sockets.AddressFamily]::InterNetworkV6 },
    @{ Direccion = '127.0.0.1'; Familia = [Net.Sockets.AddressFamily]::InterNetwork }
  )
  foreach ($destino in $destinos) {
    try {
      $cliente = New-Object Net.Sockets.TcpClient($destino.Familia)
      $cliente.Connect($destino.Direccion, $Puerto)
      $cliente.Close()
      return $true
    } catch { }
  }
  return $false
}

if (Test-Puerto -Puerto $puerto) {
  Write-Host "El servidor ya estaba en marcha en $url."
} else {
  Write-Host 'Iniciando el servidor del lector...'
  Start-Process -FilePath 'cmd.exe' -WorkingDirectory $proyecto -WindowStyle Minimized `
    -ArgumentList "/c title Servidor Margen & npm run dev -- --port $puerto"

  $limite = (Get-Date).AddSeconds(120)
  while (-not (Test-Puerto -Puerto $puerto)) {
    if ((Get-Date) -gt $limite) {
      Write-Warning "El servidor no respondio en $url. Revisa la ventana 'Servidor Margen'."
      Read-Host 'Pulsa Enter para cerrar'
      exit 1
    }
    Start-Sleep -Milliseconds 700
  }
  Write-Host "Servidor listo en $url."
}

Start-Process $url

# Loopback API

Use 127.0.0.1 port 8765 and Authorization Bearer plus the configured token. Requests with an Origin header are rejected. Electron makes calls from its main process through a limited IPC bridge. Never expose this service publicly.

| Method | Path | Result |
| --- | --- | --- |
| POST | /run | JSON instruction string and optional resume execution ID. Returns id |
| POST | /stop/{run} | Request cooperative cancellation |
| POST | /approve/{run}/{nonce} | Release one waiting action |
| GET | /live | Current status, plan, observation, verification and pending approval |
| GET | /screen | PNG during active capture, otherwise 404 |
| GET | /history | Latest 100 executions |
| GET | /steps/{run} | Latest 500 transitions and evidence references |
| GET | /memory | Beliefs and latest decisions |
| GET | /versions/{subject} | Version and evidence history |
| GET | /settings | Effective non-secret configuration |

The UI polls about every 850 ms. An active execution or stale approval returns 409. To test after exporting AURA_TOKEN in PowerShell:

```powershell
$headers = @{Authorization="Bearer $env:AURA_TOKEN"}
Invoke-RestMethod http://127.0.0.1:8765/run -Method Post -Headers $headers -ContentType application/json -Body '{"instruction":"/inspect ."}'
```

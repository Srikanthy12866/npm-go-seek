# Security and privacy

Go-Seek reads host system information. Treat snapshots as potentially sensitive.

- Collect only the sections your application needs.
- Do not send snapshots to remote services without clear user consent.
- Avoid logging serial numbers, MAC addresses, IP addresses and device identifiers.
- Run host collection in Electron main/utility process, not an unrestricted renderer.
- Keep Electron context isolation enabled and node integration disabled.
- Do not pass untrusted input to shell commands or privileged operating-system APIs.
- Handle permission errors and missing hardware as expected conditions.

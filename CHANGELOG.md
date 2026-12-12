# Changelog

## [Unreleased]

### Added

- Add a private single-account workspace for transferring notes and files between devices.
- Support drag-and-drop uploads, UTF-8 editing, version checks, one-click copying and authenticated downloads.
- Package the service for Docker with a health check and a persistent data directory.

### Changed

- Raise the default upload limit from 100 MiB to 200 MiB per file while preserving the environment override.
- Use the headline “Dễ dàng đồng bộ” and let the first owner register with just a username and password. Existing accounts still require login.
- Document first-run setup, volume configuration and the single-container deployment procedure for Coolify.

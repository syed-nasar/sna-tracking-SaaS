# AWS demo deployment review sources

This directory preserves reusable, reviewed templates separately from the original workstation artifacts. It does not authorize deployment. No AWS resource, service, firewall, DNS or tracker configuration was changed to prepare it.

## Source decision

The standalone `AWS_04_1/deploy.sh` is the review baseline because it adds the centralized PostgreSQL stage prerequisite to migration, privilege reconciliation and release selection. The archived variant lacks those calls. The assessment describes the prerequisite as a required application gate. No approved host-side hash or execution transcript available in the workspace proves which file ran in AWS. Establish the installed and approved hashes before selecting the operational release candidate.

The application automation still carries the historically reviewed source pin and migration allowlist. Update both under separate release review for the committed combined TZ-01 and workspace revision and migrations 019–020. Validate migration ledger, role privileges, backups, provider compatibility and on-host network checks before activation. Do not change the pin or ledger solely to make a deployment proceed.

## Local preparation and transfer

- Build source archives from the approved Git object and automation archives from an explicit file list. Compare both private SHA-256 digests independently before accepting transfer.
- Use an authorized SSH identity, independently verified host-key fingerprint and approved instance identity in the on-host identity guard. Keep host identity files, private environment and temporary archives outside Git.
- Use template service configuration with production mode, private bindings and restrictive filesystem permissions. Replace placeholder credentials only in private host configuration.
- Stage and validate the release before service activation. PostgreSQL readiness and exact migration ledger come first, followed by authenticated Traccar, backend smoke verification and proxy activation through separate gates. Public ingress and email remain distinct gates.
- Keep the previous immutable release and assets for rollback. Take an approved database backup before 019/020. Application rollback against 020 needs a capacity and archive compatibility review because older code does not apply the new archive filter and capacity workflow. Preserve completed history and provisioning reconciliation records rather than automatically dropping tables.

## Original artifact disposition

| Original | Disposition |
|---|---|
| AWS_03_1_DEPENDENCY_ASSESSMENT.md | Retain original locally and use the sanitized dependency record alongside this README. |
| AWS_03_1_INSTALL_DEPENDENCIES.sh | Retain original. The review copy preserves AWS-DEP-05/06 as installer reuse blockers and has not been rerun. |
| AWS_04_1.rar | Keep outside commits. The exact root archive path is ignored. Fifteen members matched the loose directory by normalized text and the archived deploy script lacks the centralized database-stage gate. |
| AWS_04_1/ | Retain original. The reusable allowlisted templates have separate review copies. Keep environment values, host identity and archives outside Git. |
| AWS_04_1_DEPLOYMENT_ASSESSMENT.md | Retain original. The reusable design and review gates are summarized here. |
| AWS_04_2_TRANSFER_HANDOFF.md | Retain original. Use the generic transfer and identity requirements above for publication. Never publish a host fingerprint or instance tuple from a real environment. |

No credentials or private host data were included in the review copies. Template secrets remain placeholders.

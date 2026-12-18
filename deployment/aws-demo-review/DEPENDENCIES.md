# AWS demo dependency review record

AWS-03 is closed and accepted based on independently verified installation and isolation. The installer returned exit code 1 at the final SSH/firewall snapshot comparison. Installed versions reported by the Product Owner include Node 22.24.0, npm 10.9.9, PostgreSQL 16.16, OpenJDK 21.0.13.1, Nginx 1.24.0 and Traccar 6.18.1 on Ubuntu 24.04 amd64.

AWS-DEP-05 and AWS-DEP-06 remain unresolved. Before reuse, correct the SSH/firewall snapshot comparison and retain diagnostic snapshots on failure. Do not treat the review copy as a corrected installer. Dependency installation, private activation, public HTTPS and controlled tracker ingress, Brevo integration, and demo acceptance remain distinct. Physical tracker protocol, transport and exact ingress port require confirmed hardware and separate authorization.

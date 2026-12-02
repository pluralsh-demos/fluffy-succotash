# Deploy

Everything needed to publish and run Swag Rush, applied by [Plural](https://plural.sh) from this public repo:

| Path | Applied as | What |
|---|---|---|
| `terraform/` | Plural `InfrastructureStack` `swag-rush` (mgmt cluster) | ECR **Public** repo `swag-rush` (us-east-1) + IAM role GitHub Actions assumes via OIDC to push (only `main` and `v*` tags of this repo) |
| `kubernetes/` | Plural `ServiceDeployment` `swag-rush` → `ekslab-prod` | Deployment (2 replicas, non-root, read-only FS), Service, PDB, Ingress |

The Plural CRs that point at these folders live in the lab's infra repo (`bootstrap/stacks/swag-rush.yaml`,
`bootstrap/apps/swag-rush.yaml`). `*.liquid` files are templated by Plural:

- `imports["swag-rush"].repository_uri` — the stack's output, so the image URI never needs hand-editing
- `configuration.hostname` — `swag-rush.lab.pocs.plural.sh`
- `configuration.imageTag` — `latest` by default; set to a commit SHA for pinned rollouts

Ingress: `ingressClassName: traefik`, TLS secret `swag-rush-tls` issued by cert-manager's `dns01` ClusterIssuer
(Route53 DNS-01, so it works with any ingress class); external-dns publishes the host into `lab.pocs.plural.sh`.

After the stack applies, wire its outputs into this repo's workflow:

```bash
gh variable set AWS_ROLE_ARN       --body <push_role_arn>
gh variable set ECR_REPOSITORY_URI --body <repository_uri>
```

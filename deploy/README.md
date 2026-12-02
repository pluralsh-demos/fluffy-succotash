# Deploy

Everything needed to publish and run Swag Rush lives in this public repo and is applied by [Plural](https://plural.sh):

| Path | Applied as | What |
|---|---|---|
| `plural/swag-rush.yaml` | `kubectl apply` once on the Plural mgmt cluster | GitRepository (this repo), InfrastructureStack and ServiceDeployment below |
| `terraform/` | Plural `InfrastructureStack` `swag-rush` (mgmt cluster) | ECR **Public** repo `swag-rush` (us-east-1) + IAM role GitHub Actions assumes via OIDC to push (only `main` and `v*` tags of this repo) |
| `kubernetes/` | Plural `ServiceDeployment` `swag-rush` → `ekslab-prod` | Deployment (2 replicas, non-root, read-only FS), Service, PDB, Ingress |

## Bootstrap (one time)

```bash
kubectl apply -f deploy/plural/swag-rush.yaml   # against the Plural management cluster
```

Then approve the `swag-rush` stack run in the Plural console. From then on, changes merged to `main` here roll out
automatically.

## Templating

`*.liquid` files are templated by Plural:

- `imports["swag-rush"].repository_uri` — the stack's output, so the image URI never needs hand-editing
- `configuration.hostname` — `swag-rush.lab.pocs.plural.sh`
- `configuration.imageTag` — `latest` by default; set to a commit SHA for pinned rollouts

Ingress: `ingressClassName: traefik`, TLS secret `swag-rush-tls` issued by cert-manager's `dns01` ClusterIssuer
(Route53 DNS-01, so it works with any ingress class); external-dns publishes the host into `lab.pocs.plural.sh`.

## Wire up publishing

After the stack applies, set its outputs on this repo so the workflow can push:

```bash
gh variable set AWS_ROLE_ARN       --body <push_role_arn>
gh variable set ECR_REPOSITORY_URI --body <repository_uri>
```

Pre-flight checks on `ekslab-prod` (not verifiable from outside the cluster): an IngressClass named `traefik` exists,
and the `dns01` ClusterIssuer is installed. If the AWS account already has the GitHub OIDC provider
(`token.actions.githubusercontent.com`), set the stack variable `create_github_oidc_provider = false`.
